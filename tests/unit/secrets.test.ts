// © 2026 VIDAL ECOSYSTEM
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, generateWebhookSecret, parseKey } from "@/lib/crypto/secrets";

const key1 = randomBytes(32);
const key2 = randomBytes(32);

describe("secretos de webhook", () => {
  it("cifra y descifra; el texto cifrado no contiene el secreto y cabe en la columna", () => {
    const secret = generateWebhookSecret();
    const payload = encryptSecret(secret, key1);
    expect(payload).toMatch(/^v1:/);
    expect(payload).not.toContain(secret.slice(6));
    expect(payload.length).toBeGreaterThanOrEqual(40);
    expect(payload.length).toBeLessThanOrEqual(512);
    expect(decryptSecret(payload, { 1: key1 })).toBe(secret);
  });

  it("dos cifrados del mismo secreto son distintos (IV aleatorio)", () => {
    expect(encryptSecret("a", key1)).not.toBe(encryptSecret("a", key1));
  });

  it("rechaza clave equivocada, versión desconocida y texto manipulado", () => {
    const payload = encryptSecret("whsec_x", key1);
    expect(() => decryptSecret(payload, { 1: key2 })).toThrow();
    expect(() => decryptSecret(payload, { 2: key1 })).toThrow(/Versión/);
    const tampered = payload.slice(0, -4) + (payload.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect(() => decryptSecret(tampered, { 1: key1 })).toThrow();
  });

  it("rota con versión 2 manteniendo la 1", () => {
    const old = encryptSecret("s1", key1, 1);
    const neu = encryptSecret("s2", key2, 2);
    const ring = { 1: key1, 2: key2 };
    expect(decryptSecret(old, ring)).toBe("s1");
    expect(decryptSecret(neu, ring)).toBe("s2");
  });

  it("parseKey exige 32 bytes", () => {
    expect(parseKey(key1.toString("base64")).equals(key1)).toBe(true);
    expect(() => parseKey(randomBytes(16).toString("base64"))).toThrow();
  });
});
