// © 2026 VIDAL ECOSYSTEM
// Autenticación de n8n y del worker con tokens propios (ADR-0008). Función pura: los tokens se pasan como argumento.
import { createHash, timingSafeEqual } from "node:crypto";

export type ServiceConsumer = "n8n" | "worker" | "maintenance";

export type ServiceTokens = {
  FLOWPILOT_SERVICE_TOKEN: string;
  FLOWPILOT_SERVICE_TOKEN_PREVIOUS?: string;
  FLOWPILOT_WORKER_TOKEN?: string;
  FLOWPILOT_WORKER_TOKEN_PREVIOUS?: string;
  FLOWPILOT_MAINTENANCE_TOKEN?: string;
  FLOWPILOT_MAINTENANCE_TOKEN_PREVIOUS?: string;
};

const digest = (value: string) => createHash("sha256").update(value).digest();

function acceptedTokens(consumer: ServiceConsumer, tokens: ServiceTokens): string[] {
  const candidates =
    consumer === "n8n"
      ? [tokens.FLOWPILOT_SERVICE_TOKEN, tokens.FLOWPILOT_SERVICE_TOKEN_PREVIOUS]
      : consumer === "worker"
        ? [tokens.FLOWPILOT_WORKER_TOKEN, tokens.FLOWPILOT_WORKER_TOKEN_PREVIOUS]
        : [tokens.FLOWPILOT_MAINTENANCE_TOKEN, tokens.FLOWPILOT_MAINTENANCE_TOKEN_PREVIOUS];
  return candidates.filter((token): token is string => token !== undefined);
}

/** Comprueba `Authorization: Bearer <token>`. Compara siempre todos los candidatos, en tiempo constante. */
export function isAuthorized(header: string | null, consumer: ServiceConsumer, tokens: ServiceTokens): boolean {
  const presented = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
  if (!presented) return false;
  const candidate = digest(presented);
  return acceptedTokens(consumer, tokens).reduce((ok, token) => timingSafeEqual(candidate, digest(token)) || ok, false);
}
