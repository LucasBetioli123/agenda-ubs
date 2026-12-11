export interface Profissional {
  id: number;
  nome: string;
  especialidade: string;
}

export interface Horario {
  inicio: string;
  livre: boolean;
  agendamentoId?: number;
  status?: "agendado" | "presente" | "faltou";
  paciente?: string;
  cns?: string;
}

export interface Agenda {
  profissional: Profissional;
  data: string;
  horarios: Horario[];
}

export interface Paciente {
  id: number;
  nome: string;
  cns: string;
}

export class ErroApi extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

/** Cliente da API. Recebe o fetch por parâmetro para os testes não precisarem de servidor. */
export function criarApi(base: string, f: typeof fetch = (...a) => fetch(...a)) {
  async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
    const r = await f(`${base}${caminho}`, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) throw new ErroApi(r.status, corpo.erro ?? `erro ${r.status}`);
    return corpo as T;
  }

  return {
    profissionais: () => chamar<Profissional[]>("/profissionais"),
    agenda: (data: string, profissionalId: number) =>
      chamar<Agenda>(`/agenda?data=${data}&profissionalId=${profissionalId}`),
    buscarPaciente: (cns: string) => chamar<Paciente>(`/pacientes?cns=${encodeURIComponent(cns)}`),
    agendar: (pacienteId: number, profissionalId: number, inicio: string) =>
      chamar("/agendamentos", { method: "POST", body: JSON.stringify({ pacienteId, profissionalId, inicio }) }),
    cancelar: (id: number, motivo: string) =>
      chamar(`/agendamentos/${id}/cancelar`, { method: "POST", body: JSON.stringify({ motivo }) }),
    checkin: (id: number) => chamar(`/agendamentos/${id}/checkin`, { method: "POST" }),
  };
}

export type Api = ReturnType<typeof criarApi>;
