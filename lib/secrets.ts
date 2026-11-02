// © 2026 VIDAL ECOSYSTEM
import "server-only";
import { encryptSecret, decryptSecret, parseKey, type KeyRing } from "@/lib/crypto/secrets";
import { getServerEnv } from "@/lib/env";

export const CURRENT_KEY_VERSION = 1;

function keyRing(): KeyRing {
  return { [CURRENT_KEY_VERSION]: parseKey(getServerEnv().FLOWPILOT_SECRETS_KEY) };
}

export function sealSecret(plain: string): { ciphertext: string; version: number } {
  return { ciphertext: encryptSecret(plain, parseKey(getServerEnv().FLOWPILOT_SECRETS_KEY), CURRENT_KEY_VERSION), version: CURRENT_KEY_VERSION };
}

export function openSecret(ciphertext: string): string {
  return decryptSecret(ciphertext, keyRing());
}
