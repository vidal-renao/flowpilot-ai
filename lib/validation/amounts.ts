// © 2026 VIDAL ECOSYSTEM
// Importes en céntimos enteros para evitar errores de coma flotante. Tolerancia de ADR-0010.

export const AMOUNT_TOLERANCE = 0.05;

const cents = (value: number) => Math.round(value * 100);

export function amountsMatch(actual: number, expected: number, tolerance = AMOUNT_TOLERANCE): boolean {
  return Math.abs(cents(actual) - cents(expected)) <= cents(tolerance);
}

/** IVA declarado frente a neto × tipo. */
export function vatMatches(net: number, rate: number, vat: number, tolerance = AMOUNT_TOLERANCE): boolean {
  return amountsMatch(vat, (net * rate) / 100, tolerance);
}
