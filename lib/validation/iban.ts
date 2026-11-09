// © 2026 VIDAL ECOSYSTEM
// IBAN: formato, longitud por país y dígito de control ISO 13616 (mod 97). Sin red.

const LENGTHS: Record<string, number> = { CH: 21, LI: 21, DE: 22, AT: 20, FR: 27, IT: 27, ES: 24 };

export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

function mod97(iban: string): number {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const value = Number.parseInt(char, 36);
    remainder = (remainder * (value > 9 ? 100 : 10) + value) % 97;
  }
  return remainder;
}

export function isValidIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const expected = LENGTHS[iban.slice(0, 2)];
  if (expected !== undefined && iban.length !== expected) return false;
  return mod97(iban) === 1;
}

/** IBAN QR: CH o LI con IID entre 30000 y 31999. Exige referencia QR en el pago. */
export function isQrIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!/^(CH|LI)\d{2}\d{5}/.test(iban)) return false;
  const iid = Number(iban.slice(4, 9));
  return iid >= 30000 && iid <= 31999;
}
