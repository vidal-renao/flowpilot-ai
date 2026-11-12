// © 2026 VIDAL ECOSYSTEM
import "server-only";
import { buildKeyRing } from "@/lib/crypto/key-ring";
import { encryptSecret, decryptSecret } from "@/lib/crypto/secrets";
import { getServerEnv } from "@/lib/env";

export function sealSecret(plain: string): { ciphertext: string; version: number } {
  const { current } = buildKeyRing(getServerEnv());
  return { ciphertext: encryptSecret(plain, current.key, current.version), version: current.version };
}

/** Descifra con la clave de la versión que lleva el texto: vale la actual y la anterior durante una rotación. */
export function openSecret(ciphertext: string): string {
  return decryptSecret(ciphertext, buildKeyRing(getServerEnv()).ring);
}
