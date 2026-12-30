import { describe, expect, it } from "vitest";
import { cnsValido } from "../../api/src/cns";
import { criarApi } from "./api";
import { criarServidor, exemplos, PACIENTES } from "./demo";

const SEGUNDA = "2026-08-03";

describe("servidor da demonstração", () => {
  it("segue as regras da API: horário único, paciente em um lugar só, fim de semana e expediente", async () => {
    const api = criarApi("", criarServidor());
    await api.agendar(1, 1, `${SEGUNDA}T07:00`);
    await expect(api.agendar(2, 1, `${SEGUNDA}T07:00`)).rejects.toThrow("horário já ocupado");
    await expect(api.agendar(1, 3, `${SEGUNDA}T07:00`)).rejects.toThrow("paciente já tem consulta nesse horário");
    await expect(api.agendar(1, 1, "2026-08-01T07:00")).rejects.toThrow("a UBS não atende no fim de semana");
    await expect(api.agendar(1, 1, `${SEGUNDA}T07:10`)).rejects.toThrow("horário fora do expediente");
  });

  it("cancelar libera o horário e não vale depois da chegada", async () => {
    const api = criarApi("", criarServidor());
    await api.agendar(1, 1, `${SEGUNDA}T07:00`);
    await api.cancelar(1, "viagem");
    await api.agendar(2, 1, `${SEGUNDA}T07:00`);
    await api.checkin(2);
    await expect(api.cancelar(2, "viagem")).rejects.toThrow("agendamento está presente");
    expect((await api.agenda(SEGUNDA, 1)).horarios[0]).toMatchObject({ status: "presente", paciente: PACIENTES[1].nome });
  });

  it("os cartões de exemplo são válidos e a resposta esconde o número", async () => {
    expect(PACIENTES.every((p) => cnsValido(p.cns))).toBe(true);
    const api = criarApi("", criarServidor());
    expect((await api.buscarPaciente(PACIENTES[0].cns)).cns).toBe(`*** **** **** ${PACIENTES[0].cns.slice(-4)}`);
    await expect(api.buscarPaciente("123")).rejects.toThrow("informe um CNS válido");
  });

  it("a agenda de exemplo não tem conflito", () => {
    const lista = exemplos(new Date(`${SEGUNDA}T12:00`));
    expect(lista.length).toBeGreaterThan(50);
    expect(new Set(lista.map((a) => a.inicio + "p" + a.profissionalId)).size).toBe(lista.length);
    expect(new Set(lista.map((a) => a.inicio + "c" + a.pacienteId)).size).toBe(lista.length);
  });
});
