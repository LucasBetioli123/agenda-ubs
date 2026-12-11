import Fastify, { type FastifyReply } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { diaUtil, horariosDoDia, horarioValido, type Expediente } from "./agenda.js";
import { cnsValido, mascararCns, somenteDigitos } from "./cns.js";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DATA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const NovoPaciente = z.object({
  nome: z.string().trim().min(3),
  cns: z.string().refine(cnsValido, "CNS inválido"),
  dataNascimento: z.string().regex(DATA),
  telefone: z.string().optional(),
});

const NovoAgendamento = z.object({
  pacienteId: z.number().int().positive(),
  profissionalId: z.number().int().positive(),
  inicio: z.string().regex(DATA_HORA, "use YYYY-MM-DDTHH:MM"),
});

const Cancelamento = z.object({ motivo: z.string().trim().min(3) });

type Profissional = Expediente & { id: number; nome: string; especialidade: string };

function erro(reply: FastifyReply, status: number, mensagem: string, detalhes?: unknown) {
  return reply.code(status).send({ erro: mensagem, detalhes });
}

/** Postgres 23505 = unique_violation */
const violouUnicidade = (e: unknown, indice?: string) =>
  (e as { code?: string }).code === "23505" &&
  (!indice || (e as { constraint?: string }).constraint === indice);

export function criarApp(pool: pg.Pool) {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  async function profissional(id: number): Promise<Profissional | undefined> {
    const { rows } = await pool.query<Profissional>("SELECT * FROM profissional WHERE id = $1", [id]);
    return rows[0];
  }

  app.get("/health", async () => ({ ok: true }));

  app.get("/profissionais", async () => {
    const { rows } = await pool.query("SELECT * FROM profissional ORDER BY nome");
    return rows;
  });

  app.post("/pacientes", async (req, reply) => {
    const body = NovoPaciente.safeParse(req.body);
    if (!body.success) return erro(reply, 400, "dados inválidos", body.error.issues);
    const { nome, cns, dataNascimento, telefone } = body.data;
    try {
      const { rows } = await pool.query(
        `INSERT INTO paciente (nome, cns, data_nascimento, telefone) VALUES ($1, $2, $3, $4)
         RETURNING id, nome, data_nascimento`,
        [nome, somenteDigitos(cns), dataNascimento, telefone ?? null],
      );
      return reply.code(201).send({ ...rows[0], cns: mascararCns(cns) });
    } catch (e) {
      if (violouUnicidade(e)) return erro(reply, 409, "já existe paciente com esse CNS");
      throw e;
    }
  });

  /** Busca pelo CNS completo (balcão da recepção). Nunca lista pacientes sem filtro. */
  app.get("/pacientes", async (req, reply) => {
    const cns = somenteDigitos(String((req.query as { cns?: string }).cns ?? ""));
    if (!cnsValido(cns)) return erro(reply, 400, "informe um CNS válido");
    const { rows } = await pool.query("SELECT id, nome, data_nascimento, cns FROM paciente WHERE cns = $1", [cns]);
    if (!rows[0]) return erro(reply, 404, "paciente não encontrado");
    return { ...rows[0], cns: mascararCns(rows[0].cns) };
  });

  /** Agenda do dia de um profissional: todos os horários, livres ou ocupados. */
  app.get("/agenda", async (req, reply) => {
    const q = req.query as { data?: string; profissionalId?: string };
    if (!q.data || !DATA.test(q.data) || !q.profissionalId) {
      return erro(reply, 400, "informe data (YYYY-MM-DD) e profissionalId");
    }
    const prof = await profissional(Number(q.profissionalId));
    if (!prof) return erro(reply, 404, "profissional não encontrado");
    const { rows } = await pool.query(
      `SELECT a.id, a.inicio, a.status, p.nome AS paciente, p.cns
         FROM agendamento a JOIN paciente p ON p.id = a.paciente_id
        WHERE a.profissional_id = $1 AND a.inicio::date = $2 AND a.status <> 'cancelado'`,
      [prof.id, q.data],
    );
    const porHorario = new Map(rows.map((r) => [r.inicio, r]));
    const horarios = diaUtil(q.data) ? horariosDoDia(q.data, prof) : [];
    return {
      profissional: { id: prof.id, nome: prof.nome, especialidade: prof.especialidade },
      data: q.data,
      horarios: horarios.map((inicio) => {
        const a = porHorario.get(inicio);
        return a
          ? { inicio, livre: false, agendamentoId: a.id, status: a.status, paciente: a.paciente, cns: mascararCns(a.cns) }
          : { inicio, livre: true };
      }),
    };
  });

  app.post("/agendamentos", async (req, reply) => {
    const body = NovoAgendamento.safeParse(req.body);
    if (!body.success) return erro(reply, 400, "dados inválidos", body.error.issues);
    const { pacienteId, profissionalId, inicio } = body.data;
    const prof = await profissional(profissionalId);
    if (!prof) return erro(reply, 404, "profissional não encontrado");
    if (!diaUtil(inicio.slice(0, 10))) return erro(reply, 422, "a UBS não atende no fim de semana");
    if (!horarioValido(inicio, prof)) return erro(reply, 422, "horário fora do expediente do profissional");
    try {
      const { rows } = await pool.query(
        `INSERT INTO agendamento (paciente_id, profissional_id, inicio) VALUES ($1, $2, $3)
         RETURNING id, paciente_id, profissional_id, inicio, status`,
        [pacienteId, profissionalId, inicio],
      );
      return reply.code(201).send(rows[0]);
    } catch (e) {
      if (violouUnicidade(e, "uq_horario_ativo")) return erro(reply, 409, "horário já ocupado");
      if (violouUnicidade(e, "uq_paciente_horario_ativo")) {
        return erro(reply, 409, "paciente já tem consulta nesse horário");
      }
      if ((e as { code?: string }).code === "23503") return erro(reply, 404, "paciente não encontrado");
      throw e;
    }
  });

  async function mudarStatus(id: number, de: string[], para: string, motivo: string | null, reply: FastifyReply) {
    const { rows } = await pool.query(
      `UPDATE agendamento SET status = $2, motivo_cancelamento = COALESCE($3, motivo_cancelamento)
        WHERE id = $1 AND status = ANY($4) RETURNING id, inicio, status`,
      [id, para, motivo, de],
    );
    if (rows[0]) return rows[0];
    const existe = await pool.query("SELECT status FROM agendamento WHERE id = $1", [id]);
    if (!existe.rows[0]) return erro(reply, 404, "agendamento não encontrado");
    return erro(reply, 409, `agendamento está ${existe.rows[0].status}`);
  }

  app.post("/agendamentos/:id/cancelar", async (req, reply) => {
    const body = Cancelamento.safeParse(req.body);
    if (!body.success) return erro(reply, 400, "informe o motivo do cancelamento");
    return mudarStatus(Number((req.params as { id: string }).id), ["agendado"], "cancelado", body.data.motivo, reply);
  });

  app.post("/agendamentos/:id/checkin", async (req, reply) =>
    mudarStatus(Number((req.params as { id: string }).id), ["agendado"], "presente", null, reply));

  return app;
}
