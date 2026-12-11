import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarApp } from "../src/app.js";
import { criarPool, migrar, seed } from "../src/db.js";

const url = process.env.TEST_DATABASE_URL;
const SEGUNDA = "2027-03-01";

describe.skipIf(!url)("API com PostgreSQL", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let pacienteId: number;
  let outroPacienteId: number;
  let dra: number;

  beforeAll(async () => {
    pool = criarPool(url);
    await pool.query("DROP TABLE IF EXISTS agendamento, paciente, profissional CASCADE");
    await migrar(pool);
    await seed(pool);
    app = criarApp(pool);
    const profs = (await app.inject({ url: "/profissionais" })).json();
    dra = profs.find((p: { nome: string }) => p.nome.startsWith("Dra. Ana")).id;
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  it("cadastra paciente e devolve o CNS mascarado", async () => {
    const r = await app.inject({
      method: "POST", url: "/pacientes",
      payload: { nome: "Maria da Silva", cns: "198765432100003", dataNascimento: "1980-05-10" },
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().cns).toBe("*** **** **** 0003");
    pacienteId = r.json().id;

    const outro = await app.inject({
      method: "POST", url: "/pacientes",
      payload: { nome: "João Pereira", cns: "700000000000005", dataNascimento: "2015-01-20" },
    });
    outroPacienteId = outro.json().id;
  });

  it("recusa CNS inválido e CNS repetido", async () => {
    const invalido = await app.inject({
      method: "POST", url: "/pacientes",
      payload: { nome: "Teste", cns: "198765432100004", dataNascimento: "1990-01-01" },
    });
    expect(invalido.statusCode).toBe(400);
    const repetido = await app.inject({
      method: "POST", url: "/pacientes",
      payload: { nome: "Outra Maria", cns: "198765432100003", dataNascimento: "1990-01-01" },
    });
    expect(repetido.statusCode).toBe(409);
  });

  it("encontra paciente pelo CNS", async () => {
    const r = await app.inject({ url: "/pacientes?cns=198765432100003" });
    expect(r.json().id).toBe(pacienteId);
  });

  it("agenda, mostra na agenda do dia e impede horário fora da grade ou no fim de semana", async () => {
    const ok = await app.inject({
      method: "POST", url: "/agendamentos",
      payload: { pacienteId, profissionalId: dra, inicio: `${SEGUNDA}T07:20` },
    });
    expect(ok.statusCode).toBe(201);

    const agenda = (await app.inject({ url: `/agenda?data=${SEGUNDA}&profissionalId=${dra}` })).json();
    expect(agenda.horarios).toHaveLength(15); // 07:00 às 12:00, de 20 em 20 minutos
    const ocupado = agenda.horarios.find((h: { inicio: string }) => h.inicio === `${SEGUNDA}T07:20`);
    expect(ocupado).toMatchObject({ livre: false, paciente: "Maria da Silva", cns: "*** **** **** 0003" });

    const foraDaGrade = await app.inject({
      method: "POST", url: "/agendamentos",
      payload: { pacienteId, profissionalId: dra, inicio: `${SEGUNDA}T07:25` },
    });
    expect(foraDaGrade.statusCode).toBe(422);
    const sabado = await app.inject({
      method: "POST", url: "/agendamentos",
      payload: { pacienteId, profissionalId: dra, inicio: "2027-03-06T07:20" },
    });
    expect(sabado.statusCode).toBe(422);
  });

  it("duas recepcionistas no mesmo horário: só uma consegue", async () => {
    const tentativas = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        app.inject({
          method: "POST", url: "/agendamentos",
          payload: { pacienteId: i % 2 ? pacienteId : outroPacienteId, profissionalId: dra, inicio: `${SEGUNDA}T09:00` },
        }),
      ),
    );
    const codigos = tentativas.map((t) => t.statusCode).sort();
    expect(codigos.filter((c) => c === 201)).toHaveLength(1);
    expect(codigos.filter((c) => c === 409)).toHaveLength(9);
  });

  it("cancelar libera o horário; cancelar de novo dá 409", async () => {
    const criado = await app.inject({
      method: "POST", url: "/agendamentos",
      payload: { pacienteId: outroPacienteId, profissionalId: dra, inicio: `${SEGUNDA}T10:00` },
    });
    const id = criado.json().id;
    expect((await app.inject({ method: "POST", url: `/agendamentos/${id}/cancelar`, payload: {} })).statusCode).toBe(400);
    const cancelado = await app.inject({
      method: "POST", url: `/agendamentos/${id}/cancelar`, payload: { motivo: "paciente pediu" },
    });
    expect(cancelado.json().status).toBe("cancelado");
    const denovo = await app.inject({
      method: "POST", url: `/agendamentos/${id}/cancelar`, payload: { motivo: "paciente pediu" },
    });
    expect(denovo.statusCode).toBe(409);

    const reagendado = await app.inject({
      method: "POST", url: "/agendamentos",
      payload: { pacienteId, profissionalId: dra, inicio: `${SEGUNDA}T10:00` },
    });
    expect(reagendado.statusCode).toBe(201);
    const checkin = await app.inject({ method: "POST", url: `/agendamentos/${reagendado.json().id}/checkin` });
    expect(checkin.json().status).toBe("presente");
  });
});
