// © 2026 VIDAL ECOSYSTEM
// Firma HMAC de webhooks (ADR-0007): v1=<hex HMAC-SHA256(secreto, "<timestamp>.<cuerpo>")>.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-flowpilot-signature";
export const TIMESTAMP_HEADER = "x-flowpilot-timestamp";
export const FILENAME_HEADER = "x-flowpilot-filename";

export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacHex(secret: string, timestamp: string, body: Uint8Array): string {
  return createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest("hex");
}

/** Firma un cuerpo (lo usan el script de pruebas y los clientes de ejemplo). */
export function signBody(secret: string, timestamp: number, body: Uint8Array): string {
  return `v1=${hmacHex(secret, String(timestamp), body)}`;
}

export type VerifyFailure = "missing" | "bad_timestamp" | "expired" | "bad_signature";
export type VerifyResult = { ok: true; signatureHash: string } | { ok: false; reason: VerifyFailure };

export function verifySignature(input: {
  secret: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  body: Uint8Array;
  nowSeconds: number;
  windowSeconds: number;
}): VerifyResult {
  const { timestampHeader, signatureHeader } = input;
  if (!timestampHeader || !signatureHeader) return { ok: false, reason: "missing" };
  if (!/^\d{9,11}$/.test(timestampHeader)) return { ok: false, reason: "bad_timestamp" };
  if (Math.abs(input.nowSeconds - Number(timestampHeader)) > input.windowSeconds) return { ok: false, reason: "expired" };

  const match = /^v1=([0-9a-f]{64})$/.exec(signatureHeader.trim());
  if (!match?.[1]) return { ok: false, reason: "bad_signature" };

  const expected = Buffer.from(hmacHex(input.secret, timestampHeader, input.body), "hex");
  const received = Buffer.from(match[1], "hex");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return { ok: false, reason: "bad_signature" };
  }
  return { ok: true, signatureHash: sha256Hex(match[1]) };
}

/** Un PDF empieza por `%PDF-`. */
export function isPdf(body: Uint8Array): boolean {
  return body.length > 5 && Buffer.from(body.subarray(0, 5)).toString("latin1") === "%PDF-";
}

/** Nombre de fichero seguro para mostrar (sin rutas ni caracteres de control). */
export function safeFileName(value: string | null | undefined): string {
  const base = (value ?? "").split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255);
  return clean.length > 0 ? clean : "documento.pdf";
}
