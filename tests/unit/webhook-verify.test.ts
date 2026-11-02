// © 2026 VIDAL ECOSYSTEM
import { describe, expect, it } from "vitest";
import { isPdf, safeFileName, signBody, verifySignature } from "@/lib/webhook/verify";

const secret = "whsec_test";
const body = new TextEncoder().encode("%PDF-1.7 contenido de prueba");
const now = 1_800_000_000;

function check(over: Partial<Parameters<typeof verifySignature>[0]> = {}) {
  return verifySignature({
    secret,
    timestampHeader: String(now),
    signatureHeader: signBody(secret, now, body),
    body,
    nowSeconds: now,
    windowSeconds: 300,
    ...over,
  });
}

describe("verifySignature", () => {
  it("acepta una firma correcta y devuelve un hash de 64 hex", () => {
    const r = check();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.signatureHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rechaza cabeceras ausentes, timestamp raro o fuera de ventana", () => {
    expect(check({ signatureHeader: null })).toEqual({ ok: false, reason: "missing" });
    expect(check({ timestampHeader: "ayer" })).toEqual({ ok: false, reason: "bad_timestamp" });
    expect(check({ nowSeconds: now + 301 })).toEqual({ ok: false, reason: "expired" });
  });

  it("rechaza otro secreto, otro cuerpo, otro timestamp o formato distinto", () => {
    expect(check({ secret: "whsec_otro" })).toEqual({ ok: false, reason: "bad_signature" });
    expect(check({ body: new TextEncoder().encode("%PDF-1.7 cambiado") })).toEqual({ ok: false, reason: "bad_signature" });
    expect(check({ signatureHeader: signBody(secret, now - 1, body) })).toEqual({ ok: false, reason: "bad_signature" });
    expect(check({ signatureHeader: "sha256=abc" })).toEqual({ ok: false, reason: "bad_signature" });
  });
});

describe("isPdf y safeFileName", () => {
  it("detecta PDF por la cabecera", () => {
    expect(isPdf(body)).toBe(true);
    expect(isPdf(new TextEncoder().encode("<html>"))).toBe(false);
    expect(isPdf(new Uint8Array())).toBe(false);
  });

  it("limpia rutas y caracteres de control", () => {
    expect(safeFileName("C:\\tmp\\factura 01.pdf")).toBe("factura 01.pdf");
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("a\u0000b.pdf")).toBe("ab.pdf");
    expect(safeFileName("")).toBe("documento.pdf");
  });
});
