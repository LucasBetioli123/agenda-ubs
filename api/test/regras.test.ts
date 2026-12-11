import { describe, expect, it } from "vitest";
import { diaUtil, horariosDoDia, horarioValido } from "../src/agenda.js";
import { cnsValido, mascararCns } from "../src/cns.js";

describe("CNS", () => {
  it("aceita números definitivos e provisórios válidos", () => {
    expect(cnsValido("198765432100003")).toBe(true);
    expect(cnsValido("200 0000 0001 0009")).toBe(true); // com espaços, como vem impresso no cartão
    expect(cnsValido("700000000000005")).toBe(true);
  });

  it("rejeita dígito errado, tamanho errado e prefixo inválido", () => {
    expect(cnsValido("198765432100004")).toBe(false);
    expect(cnsValido("19876543210000")).toBe(false);
    expect(cnsValido("300000000000005")).toBe(false);
    expect(cnsValido("")).toBe(false);
  });

  it("mascara tudo menos os 4 últimos dígitos", () => {
    expect(mascararCns("198765432100003")).toBe("*** **** **** 0003");
  });
});

describe("agenda", () => {
  const manha = { inicio_min: 7 * 60, fim_min: 8 * 60, duracao_min: 20 };

  it("gera os horários do expediente sem passar do fim", () => {
    expect(horariosDoDia("2027-03-01", manha)).toEqual(["2027-03-01T07:00", "2027-03-01T07:20", "2027-03-01T07:40"]);
    expect(horariosDoDia("2027-03-01", { ...manha, duracao_min: 25 })).toHaveLength(2);
  });

  it("só aceita horários que caem na grade", () => {
    expect(horarioValido("2027-03-01T07:20", manha)).toBe(true);
    expect(horarioValido("2027-03-01T07:10", manha)).toBe(false);
    expect(horarioValido("2027-03-01T08:00", manha)).toBe(false);
  });

  it("não atende sábado e domingo", () => {
    expect(diaUtil("2027-03-01")).toBe(true); // segunda
    expect(diaUtil("2027-03-06")).toBe(false); // sábado
    expect(diaUtil("2027-03-07")).toBe(false); // domingo
  });
});
