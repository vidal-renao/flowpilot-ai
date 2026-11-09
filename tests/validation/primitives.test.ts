// © 2026 VIDAL ECOSYSTEM
// IBAN, número CHE e importes (spec 004, REQ-B4-01; ADR-0010).
import { describe, expect, it } from "vitest";
import { amountsMatch, vatMatches } from "@/lib/validation/amounts";
import { isQrIban, isValidIban, normalizeIban } from "@/lib/validation/iban";
import { isValidUid, uidCheckDigit } from "@/lib/validation/uid";

describe("IBAN", () => {
  it.each([
    ["CH9300762011623852957", "ejemplo suizo público"],
    ["LI21088100002324013AA", "ejemplo de Liechtenstein"],
    ["CH4431999123000889012", "IBAN QR"],
    ["DE89370400440532013000", "ejemplo alemán"],
    ["CH93 0076 2011 6238 5295 7", "con espacios"],
    ["ch9300762011623852957", "en minúsculas"],
  ])("acepta %s (%s)", (iban) => {
    expect(isValidIban(iban)).toBe(true);
  });

  it.each([
    ["CH9300762011623852958", "dígito cambiado"],
    ["CH930076201162385295", "CH con 20 caracteres"],
    ["CH93007620116238529571", "CH con 22 caracteres"],
    ["XX9300762011623852957", "país inexistente en la tabla y control falso"],
    ["CH93-0076-2011", "caracteres no válidos"],
    ["", "vacío"],
  ])("rechaza %s (%s)", (iban) => {
    expect(isValidIban(iban)).toBe(false);
  });

  it("normaliza espacios y mayúsculas", () => {
    expect(normalizeIban(" ch93 0076 2011 6238 5295 7 ")).toBe("CH9300762011623852957");
  });

  it("detecta el IBAN QR por su IID 30000–31999", () => {
    expect(isQrIban("CH4431999123000889012")).toBe(true);
    expect(isQrIban("CH9300762011623852957")).toBe(false);
    expect(isQrIban("DE89370400440532013000")).toBe(false);
  });
});

describe("número CHE", () => {
  it("reproduce el ejemplo de eCH-0097 (CHE-109.322.551)", () => {
    expect(uidCheckDigit("10932255")).toBe(1);
    expect(isValidUid("CHE-109.322.551")).toBe(true);
  });

  it.each(["CHE-123.456.788", "CHE-123.456.788 MWST", "CHE-109.322.551 TVA", "CHE109322551"])("acepta %s", (uid) => {
    expect(isValidUid(uid)).toBe(true);
  });

  it.each([
    ["CHE-123.456.789", "dígito incorrecto (el simulado de B3)"],
    ["CHE-109.322.552", "dígito cambiado"],
    ["DE-109.322.551", "prefijo no CHE"],
    ["CHE-109.322.55", "8 dígitos"],
    ["", "vacío"],
  ])("rechaza %s (%s)", (uid) => {
    expect(isValidUid(uid)).toBe(false);
  });

  it("resto 0 da dígito 0 y un 10 hace el número inválido", () => {
    // Suma 5×1 + 4×0 + ... calculada a mano para estos casos.
    expect(uidCheckDigit("00000000")).toBe(0);
    const ten = Array.from({ length: 100_000_000 / 1_000_000 }, (_, i) => String(i).padStart(8, "0")).find((d) => uidCheckDigit(d) === 10);
    expect(ten).toBeDefined();
    expect(isValidUid(`CHE${ten}0`)).toBe(false);
  });
});

describe("importes", () => {
  it("IVA al 8,1 % dentro de la tolerancia de 0,05", () => {
    expect(vatMatches(1000, 8.1, 81)).toBe(true);
    expect(vatMatches(1000, 8.1, 81.05)).toBe(true);
    expect(vatMatches(1000, 8.1, 81.06)).toBe(false);
    expect(vatMatches(450, 8.1, 36.45)).toBe(true);
  });

  it("tipo 0 exige IVA 0", () => {
    expect(vatMatches(100, 0, 0)).toBe(true);
    expect(vatMatches(100, 0, 0.1)).toBe(false);
  });

  it("total = neto + IVA, con tolerancia", () => {
    expect(amountsMatch(1081, 1000 + 81)).toBe(true);
    expect(amountsMatch(1081.05, 1081)).toBe(true);
    expect(amountsMatch(1081.1, 1081)).toBe(false);
  });

  it("no le afectan los errores de coma flotante", () => {
    expect(amountsMatch(0.1 + 0.2, 0.3, 0)).toBe(true);
  });
});
