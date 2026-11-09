// © 2026 VIDAL ECOSYSTEM
// Número de identificación de empresa (UID/CHE). eCH-0097 V5.2.0, apartado 2.4.2 (ADR-0010).

const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4];

/** Dígito de control para 8 dígitos. Devuelve 10 cuando ese número no se asigna. */
export function uidCheckDigit(digits: string): number {
  const sum = [...digits].reduce((acc, digit, i) => acc + Number(digit) * (WEIGHTS[i] ?? 0), 0);
  const remainder = sum % 11;
  return remainder === 0 ? 0 : 11 - remainder;
}

export function isValidUid(value: string): boolean {
  const match = /^CHE-?(\d{3})\.?(\d{3})\.?(\d{3})(?: (?:MWST|TVA|IVA))?$/.exec(value.trim());
  if (!match) return false;
  const digits = match.slice(1).join("");
  const check = uidCheckDigit(digits.slice(0, 8));
  return check !== 10 && check === Number(digits[8]);
}
