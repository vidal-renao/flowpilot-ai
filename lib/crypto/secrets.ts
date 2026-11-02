// © 2026 VIDAL ECOSYSTEM
// Cifrado de secretos de webhook (ADR-0007). Funciones puras: la clave se pasa como argumento.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export type KeyRing = Readonly<Record<number, Buffer>>;

/** Decodifica una clave AES-256 en base64 (32 bytes). */
export function parseKey(base64: string): Buffer {
  const key = Buffer.from(base64, "base64");
  if (key.length !== KEY_BYTES) throw new Error("La clave de cifrado debe tener 32 bytes en base64");
  return key;
}

/** Secreto nuevo para un webhook: `whsec_` + 32 bytes aleatorios en base64url. */
export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(32).toString("base64url")}`;
}

/** Cifra con AES-256-GCM. Formato: `v<versión>:<base64(iv | texto cifrado | tag)>`. */
export function encryptSecret(plain: string, key: Buffer, version = 1): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v${version}:${Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64")}`;
}

/** Descifra con la clave de la versión indicada en el propio texto. Lanza si no cuadra. */
export function decryptSecret(payload: string, keys: KeyRing): string {
  const match = /^v(\d{1,4}):([A-Za-z0-9+/=]+)$/.exec(payload);
  if (!match?.[1] || !match[2]) throw new Error("Formato de secreto cifrado no válido");
  const key = keys[Number(match[1])];
  if (!key) throw new Error("Versión de clave desconocida");
  const raw = Buffer.from(match[2], "base64");
  if (raw.length <= IV_BYTES + TAG_BYTES) throw new Error("Secreto cifrado demasiado corto");
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, IV_BYTES));
  decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
  return Buffer.concat([decipher.update(raw.subarray(IV_BYTES, raw.length - TAG_BYTES)), decipher.final()]).toString("utf8");
}
