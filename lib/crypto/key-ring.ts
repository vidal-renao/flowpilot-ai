// © 2026 VIDAL ECOSYSTEM
// Anillo de claves para rotar `FLOWPILOT_SECRETS_KEY` sin parada (SECURITY RR-9).
// La clave actual lleva la versión V y cifra; la anterior (si existe) lleva V-1 y solo descifra.
import { parseKey, type KeyRing } from "./secrets";

export type KeyRingEnv = {
  FLOWPILOT_SECRETS_KEY: string;
  FLOWPILOT_SECRETS_KEY_VERSION: number;
  FLOWPILOT_SECRETS_KEY_PREVIOUS?: string;
};

export function buildKeyRing(env: KeyRingEnv): { current: { version: number; key: Buffer }; ring: KeyRing } {
  const key = parseKey(env.FLOWPILOT_SECRETS_KEY);
  if (env.FLOWPILOT_SECRETS_KEY_PREVIOUS !== undefined && env.FLOWPILOT_SECRETS_KEY_VERSION < 2) {
    throw new Error("La clave anterior exige una versión actual >= 2");
  }
  const ring: KeyRing =
    env.FLOWPILOT_SECRETS_KEY_PREVIOUS === undefined
      ? { [env.FLOWPILOT_SECRETS_KEY_VERSION]: key }
      : {
          [env.FLOWPILOT_SECRETS_KEY_VERSION]: key,
          [env.FLOWPILOT_SECRETS_KEY_VERSION - 1]: parseKey(env.FLOWPILOT_SECRETS_KEY_PREVIOUS),
        };
  return { current: { version: env.FLOWPILOT_SECRETS_KEY_VERSION, key }, ring };
}
