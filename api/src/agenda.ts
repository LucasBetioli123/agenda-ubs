/** Regras de agenda que não dependem do banco (testadas sem Postgres). */

export interface Expediente {
  inicio_min: number;
  fim_min: number;
  duracao_min: number;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

export function minutosParaHora(min: number): string {
  return `${doisDigitos(Math.floor(min / 60))}:${doisDigitos(min % 60)}`;
}

/** Horários do dia ("YYYY-MM-DDTHH:MM") gerados a partir do expediente do profissional. */
export function horariosDoDia(data: string, e: Expediente): string[] {
  const out: string[] = [];
  for (let m = e.inicio_min; m + e.duracao_min <= e.fim_min; m += e.duracao_min) {
    out.push(`${data}T${minutosParaHora(m)}`);
  }
  return out;
}

export function horarioValido(inicio: string, e: Expediente): boolean {
  const data = inicio.slice(0, 10);
  return horariosDoDia(data, e).includes(inicio.slice(0, 16));
}

/** UBS não atende no fim de semana. */
export function diaUtil(data: string): boolean {
  const dia = new Date(`${data}T12:00:00Z`).getUTCDay();
  return dia !== 0 && dia !== 6;
}
