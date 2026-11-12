// © 2026 VIDAL ECOSYSTEM
// Rotación de FLOWPILOT_SECRETS_KEY con dos claves (SECURITY RR-9).
import { describe, expect, it } from "vitest";
import { buildKeyRing } from "@/lib/crypto/key-ring";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";

const OLD = Buffer.alloc(32, 1).toString("base64");
const NEW = Buffer.alloc(32, 2).toString("base64");

describe("buildKeyRing", () => {
  it("sin rotación: una clave, versión 1", () => {
    const { current, ring } = buildKeyRing({ FLOWPILOT_SECRETS_KEY: OLD, FLOWPILOT_SECRETS_KEY_VERSION: 1 });
    expect(current.version).toBe(1);
    expect(Object.keys(ring)).toEqual(["1"]);
  });

  it("rotando: cifra con la nueva (v2) y sigue descifrando lo cifrado con la vieja (v1)", () => {
    const before = buildKeyRing({ FLOWPILOT_SECRETS_KEY: OLD, FLOWPILOT_SECRETS_KEY_VERSION: 1 });
    const legacy = encryptSecret("secreto-antiguo", before.current.key, before.current.version);
    expect(legacy.startsWith("v1:")).toBe(true);

    const after = buildKeyRing({
      FLOWPILOT_SECRETS_KEY: NEW,
      FLOWPILOT_SECRETS_KEY_VERSION: 2,
      FLOWPILOT_SECRETS_KEY_PREVIOUS: OLD,
    });
    const fresh = encryptSecret("secreto-nuevo", after.current.key, after.current.version);
    expect(fresh.startsWith("v2:")).toBe(true);
    expect(decryptSecret(legacy, after.ring)).toBe("secreto-antiguo");
    expect(decryptSecret(fresh, after.ring)).toBe("secreto-nuevo");
  });

  it("sin la clave anterior, lo cifrado con v1 deja de poder leerse (no se adivina otra clave)", () => {
    const legacy = encryptSecret("x", Buffer.from(OLD, "base64"), 1);
    const { ring } = buildKeyRing({ FLOWPILOT_SECRETS_KEY: NEW, FLOWPILOT_SECRETS_KEY_VERSION: 2 });
    expect(() => decryptSecret(legacy, ring)).toThrow();
  });

  it("la clave anterior exige versión actual >= 2", () => {
    expect(() =>
      buildKeyRing({ FLOWPILOT_SECRETS_KEY: NEW, FLOWPILOT_SECRETS_KEY_VERSION: 1, FLOWPILOT_SECRETS_KEY_PREVIOUS: OLD }),
    ).toThrow();
  });
});
