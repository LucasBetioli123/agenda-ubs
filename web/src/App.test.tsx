import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { criarApi } from "./api";

const DIA = "2027-03-01";

/** API falsa em memória, respondendo como a API Node. */
function fetchFalso() {
  const agendados = new Map<string, { id: number; paciente: string; status: string }>();
  const chamadas: string[] = [];
  const responder = (status: number, corpo: unknown) =>
    Promise.resolve(new Response(JSON.stringify(corpo), { status }));

  const f = vi.fn((url: string, init?: RequestInit) => {
    chamadas.push(`${init?.method ?? "GET"} ${url}`);
    if (url === "/api/profissionais") {
      return responder(200, [
        { id: 1, nome: "Dra. Ana Souza", especialidade: "Clínica geral" },
        { id: 2, nome: "Dr. Paulo Lima", especialidade: "Pediatria" },
      ]);
    }
    if (url.startsWith("/api/agenda?")) {
      const horarios = ["07:00", "07:20", "07:40"].map((h) => {
        const inicio = `${DIA}T${h}`;
        const a = agendados.get(inicio);
        return a
          ? { inicio, livre: false, agendamentoId: a.id, status: a.status, paciente: a.paciente, cns: "*** **** **** 0003" }
          : { inicio, livre: true };
      });
      const id = Number(new URL(url, "http://x").searchParams.get("profissionalId"));
      return responder(200, { profissional: { id }, data: DIA, horarios });
    }
    if (url.startsWith("/api/pacientes?cns=")) {
      return url.endsWith("198765432100003")
        ? responder(200, { id: 7, nome: "Maria da Silva", cns: "*** **** **** 0003" })
        : responder(404, { erro: "paciente não encontrado" });
    }
    if (url === "/api/agendamentos") {
      const { inicio } = JSON.parse(String(init?.body));
      if (agendados.has(inicio)) return responder(409, { erro: "horário já ocupado" });
      agendados.set(inicio, { id: 99, paciente: "Maria da Silva", status: "agendado" });
      return responder(201, { id: 99 });
    }
    if (url === "/api/agendamentos/99/cancelar") {
      agendados.clear();
      return responder(200, { id: 99, status: "cancelado" });
    }
    return responder(404, { erro: "rota desconhecida" });
  });
  return { f: f as unknown as typeof fetch, chamadas, agendados };
}

describe("Agenda", () => {
  it("lista os horários do dia com o resumo de vagas", async () => {
    const { f } = fetchFalso();
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);
    expect(await screen.findByText("3 horários livres de 3")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(4);
  });

  it("agenda um paciente pelo CNS e o horário passa a aparecer ocupado", async () => {
    const user = userEvent.setup();
    const { f, chamadas } = fetchFalso();
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);

    await user.click(await screen.findByRole("button", { name: "Agendar 07:20" }));
    const form = screen.getByRole("region", { name: "agendar consulta" });
    await user.type(within(form).getByLabelText("CNS do paciente"), "198765432100003");
    await user.click(within(form).getByRole("button", { name: "Buscar" }));
    await user.click(await within(form).findByRole("button", { name: "Confirmar agendamento" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Consulta marcada para Maria da Silva");
    expect(await screen.findByText("2 horários livres de 3")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /07:20.*Maria da Silva.*\*\*\* 0003.*Agendado/ })).toBeInTheDocument();
    expect(chamadas).toContain("POST /api/agendamentos");
  });

  it("mostra o erro da API quando o paciente não existe", async () => {
    const user = userEvent.setup();
    const { f } = fetchFalso();
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);

    await user.click(await screen.findByRole("button", { name: "Agendar 07:00" }));
    await user.type(screen.getByLabelText("CNS do paciente"), "700000000000005");
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("paciente não encontrado");
  });

  it("mostra conflito quando outra recepcionista pegou o horário antes", async () => {
    const user = userEvent.setup();
    const { f, agendados } = fetchFalso();
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);

    await user.click(await screen.findByRole("button", { name: "Agendar 07:40" }));
    agendados.set(`${DIA}T07:40`, { id: 5, paciente: "Outra pessoa", status: "agendado" }); // concorrência
    await user.type(screen.getByLabelText("CNS do paciente"), "198765432100003");
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    await user.click(await screen.findByRole("button", { name: "Confirmar agendamento" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("horário já ocupado");
    expect(await screen.findByText(/Outra pessoa/)).toBeInTheDocument();
  });

  it("cancela informando o motivo e o horário volta a ficar livre", async () => {
    const user = userEvent.setup();
    const { f, agendados, chamadas } = fetchFalso();
    agendados.set(`${DIA}T07:00`, { id: 99, paciente: "Maria da Silva", status: "agendado" });
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);

    await user.click(await screen.findByRole("button", { name: "Cancelar 07:00" }));
    await user.click(screen.getByRole("button", { name: "Cancelar consulta" }));
    expect(chamadas).not.toContain("POST /api/agendamentos/99/cancelar"); // sem motivo não envia
    await user.type(screen.getByLabelText("Motivo do cancelamento"), "paciente pediu");
    await user.click(screen.getByRole("button", { name: "Cancelar consulta" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Consulta de Maria da Silva cancelada");
    expect(await screen.findByText("3 horários livres de 3")).toBeInTheDocument();
  });

  it("trocar de profissional fecha o agendamento em andamento", async () => {
    const user = userEvent.setup();
    const { f } = fetchFalso();
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);

    await user.click(await screen.findByRole("button", { name: "Agendar 07:20" }));
    await user.click(screen.getByRole("radio", { name: /Paulo Lima/ }));
    expect(screen.queryByRole("region", { name: "agendar consulta" })).not.toBeInTheDocument();
  });

  it("avisa quando o servidor está fora do ar", async () => {
    const f = vi.fn(() => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof fetch;
    render(<App api={criarApi("/api", f)} dataInicial={DIA} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão com o servidor");
  });
});
