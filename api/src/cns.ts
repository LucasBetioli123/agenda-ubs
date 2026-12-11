/**
 * Validação do Cartão Nacional de Saúde (CNS), pelo algoritmo publicado pelo Ministério da Saúde.
 * - Começa com 1 ou 2: número definitivo, derivado de um PIS de 11 dígitos.
 * - Começa com 7, 8 ou 9: número provisório; soma ponderada dos 15 dígitos deve ser múltipla de 11.
 */
export function somenteDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

function somaPonderada(digitos: string): number {
  let soma = 0;
  for (let i = 0; i < digitos.length; i++) soma += Number(digitos[i]) * (15 - i);
  return soma;
}

export function cnsValido(valor: string): boolean {
  const cns = somenteDigitos(valor);
  if (cns.length !== 15) return false;

  if (cns[0] === "1" || cns[0] === "2") {
    const pis = cns.slice(0, 11);
    let soma = somaPonderada(pis);
    let dv = 11 - (soma % 11);
    if (dv === 11) dv = 0;
    if (dv === 10) {
      soma += 2;
      dv = 11 - (soma % 11);
      return cns === `${pis}001${dv}`;
    }
    return cns === `${pis}000${dv}`;
  }

  if (["7", "8", "9"].includes(cns[0])) return somaPonderada(cns) % 11 === 0;
  return false;
}

/** Mostra só os 4 últimos dígitos: o CNS é dado pessoal de saúde (LGPD, art. 11). */
export function mascararCns(valor: string): string {
  const cns = somenteDigitos(valor);
  return `*** **** **** ${cns.slice(-4)}`;
}
