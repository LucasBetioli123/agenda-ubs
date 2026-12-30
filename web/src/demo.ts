// Demonstração no GitHub Pages (`npm run build:demo`): faz o papel da API e do PostgreSQL no navegador.
// A grade, o CNS e a máscara usam o código da própria API; os dados ficam na aba e somem ao recarregar.
import { diaUtil, horariosDoDia, horarioValido } from "../../api/src/agenda";
import { cnsValido, mascararCns, somenteDigitos } from "../../api/src/cns";
import { criarApi } from "./api";
import "./demo.css";

const PROFISSIONAIS = [
  { id: 1, nome: "Dra. Ana Souza", especialidade: "Clínica geral", inicio_min: 420, fim_min: 720, duracao_min: 20 },
  { id: 2, nome: "Dr. Paulo Lima", especialidade: "Pediatria", inicio_min: 780, fim_min: 1020, duracao_min: 30 },
  { id: 3, nome: "Enf. Carla Mendes", especialidade: "Enfermagem", inicio_min: 420, fim_min: 660, duracao_min: 15 },
];

// pessoas inventadas; os números só passam na conta do dígito verificador
export const PACIENTES = [
  { id: 1, nome: "Rosa Almeida", cns: "700000000004124" },
  { id: 2, nome: "João Batista Nunes", cns: "700000000008790" },
  { id: 3, nome: "Marina Duarte", cns: "700000000012631" },
  { id: 4, nome: "Sebastião Rocha", cns: "700000000020871" },
  { id: 5, nome: "Helena Prado", cns: "700000000033159" },
  { id: 6, nome: "Caio Fontes", cns: "700000000047206" },
  { id: 7, nome: "Luzia Moreira", cns: "700000000066480" },
  { id: 8, nome: "Davi Teles", cns: "700000000071026" },
];

interface Agendamento {
  id: number;
  pacienteId: number;
  profissionalId: number;
  inicio: string;
  status: "agendado" | "presente" | "faltou" | "cancelado";
}

export function criarServidor(iniciais: Omit<Agendamento, "id">[] = []) {
  const agendamentos: Agendamento[] = iniciais.map((a, i) => ({ id: i + 1, ...a }));
  const erro = (status: number, mensagem: string) => ({ status, corpo: { erro: mensagem } });
  const ok = (corpo: unknown, status = 200) => ({ status, corpo });

  function agendar({ pacienteId, profissionalId, inicio }: Omit<Agendamento, "id" | "status">) {
    const prof = PROFISSIONAIS.find((p) => p.id === profissionalId);
    if (!prof) return erro(404, "profissional não encontrado");
    if (!diaUtil(inicio.slice(0, 10))) return erro(422, "a UBS não atende no fim de semana");
    if (!horarioValido(inicio, prof)) return erro(422, "horário fora do expediente do profissional");
    if (!PACIENTES.some((p) => p.id === pacienteId)) return erro(404, "paciente não encontrado");
    const ativos = agendamentos.filter((a) => a.inicio === inicio && a.status !== "cancelado");
    if (ativos.some((a) => a.profissionalId === profissionalId)) return erro(409, "horário já ocupado");
    if (ativos.some((a) => a.pacienteId === pacienteId)) return erro(409, "paciente já tem consulta nesse horário");
    const novo: Agendamento = { id: agendamentos.length + 1, pacienteId, profissionalId, inicio, status: "agendado" };
    agendamentos.push(novo);
    return ok(novo, 201);
  }

  function agenda(data: string, profissionalId: number) {
    const prof = PROFISSIONAIS.find((p) => p.id === profissionalId);
    if (!prof) return erro(404, "profissional não encontrado");
    const horarios = (diaUtil(data) ? horariosDoDia(data, prof) : []).map((inicio) => {
      const a = agendamentos.find((x) => x.inicio === inicio && x.profissionalId === prof.id && x.status !== "cancelado");
      if (!a) return { inicio, livre: true };
      const { nome, cns } = PACIENTES.find((p) => p.id === a.pacienteId)!;
      return { inicio, livre: false, agendamentoId: a.id, status: a.status, paciente: nome, cns: mascararCns(cns) };
    });
    return ok({ profissional: prof, data, horarios });
  }

  function mudarStatus(id: number, para: "cancelado" | "presente") {
    const a = agendamentos.find((x) => x.id === id);
    if (!a) return erro(404, "agendamento não encontrado");
    if (a.status !== "agendado") return erro(409, `agendamento está ${a.status}`);
    a.status = para;
    return ok(a);
  }

  function responder(caminho: string, corpo: any) {
    const { pathname, searchParams: q } = new URL(caminho, "http://demo");
    if (pathname === "/profissionais") return ok([...PROFISSIONAIS].sort((a, b) => a.nome.localeCompare(b.nome)));
    if (pathname === "/agenda") return agenda(q.get("data")!, Number(q.get("profissionalId")));
    if (pathname === "/pacientes") {
      const cns = somenteDigitos(q.get("cns") ?? "");
      if (!cnsValido(cns)) return erro(400, "informe um CNS válido");
      const p = PACIENTES.find((x) => x.cns === cns);
      return p ? ok({ ...p, cns: mascararCns(cns) }) : erro(404, "paciente não encontrado");
    }
    if (pathname === "/agendamentos") return agendar(corpo);
    const [, id, acao] = pathname.match(/^\/agendamentos\/(\d+)\/(cancelar|checkin)$/) ?? [];
    if (acao === "checkin") return mudarStatus(Number(id), "presente");
    if (acao === "cancelar") {
      return corpo.motivo.trim().length < 3 ? erro(400, "informe o motivo do cancelamento") : mudarStatus(Number(id), "cancelado");
    }
    return erro(404, "não encontrado");
  }

  return (async (caminho: string, init?: RequestInit) => {
    const { status, corpo } = responder(caminho, init?.body && JSON.parse(String(init.body)));
    return new Response(JSON.stringify(corpo), { status });
  }) as typeof fetch;
}

const iso = (d: Date) => d.toLocaleDateString("sv-SE");

/** Enche a semana de `dia` e a seguinte, com menos gente marcada nos dias mais distantes. */
export function exemplos(dia: Date) {
  const out: Omit<Agendamento, "id">[] = [];
  for (let n = 0; n < 14; n++) {
    const d = new Date(dia);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + n);
    const data = iso(d);
    if (!diaUtil(data)) continue;
    for (const prof of PROFISSIONAIS) {
      horariosDoDia(data, prof).forEach((inicio, i) => {
        if ((i * 7 + n * 3 + prof.id * 5) % 10 >= (n < 7 ? 6 : 3)) return;
        const pacienteId = ((i + n + prof.id * 3) % PACIENTES.length) + 1;
        if (out.some((a) => a.inicio === inicio && a.pacienteId === pacienteId)) return;
        const passou = data < iso(dia), chegou = data === iso(dia) && i < 3;
        out.push({ pacienteId, profissionalId: prof.id, inicio, status: passou ? (i % 7 === 3 ? "faltou" : "presente") : chegou ? "presente" : "agendado" });
      });
    }
  }
  return out;
}

export function iniciarDemo() {
  const dia = new Date();
  while (!diaUtil(iso(dia))) dia.setDate(dia.getDate() + 1); // no fim de semana, abre na segunda
  const aviso = document.createElement("div");
  aviso.className = "aviso-demo";
  aviso.innerHTML = `<p>Demonstração no navegador, com pessoas inventadas. <a href="https://github.com/LucasBetioli123/agenda-ubs">Ver o código real</a></p>
    <p>Para agendar, copie um cartão: ${PACIENTES.slice(0, 3).map((p) => `<button data-cns="${p.cns}">${p.nome}</button>`).join(" ")}</p>`;
  aviso.onclick = async ({ target }) => {
    const { cns } = (target as HTMLElement).dataset;
    if (!cns) return;
    await navigator.clipboard.writeText(cns);
    (target as HTMLElement).textContent = `${cns} copiado`;
  };
  document.body.prepend(aviso);
  return { api: criarApi("", criarServidor(exemplos(dia))), dataInicial: iso(dia) };
}
