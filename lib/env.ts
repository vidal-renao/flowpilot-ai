// © 2026 VIDAL ECOSYSTEM
import { z } from "zod";

function parseWith<T extends z.ZodType>(schema: T, source: Record<string, string | undefined>): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Variables de entorno inválidas o ausentes: ${keys.join(", ")}`);
  }
  return result.data;
}

/** Variables públicas (van al navegador). Next.js solo las inyecta si se leen por nombre literal. */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function parsePublicEnv(source: Record<string, string | undefined>): PublicEnv {
  return parseWith(publicEnvSchema, source);
}

export function getPublicEnv(): PublicEnv {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

/** Variables del servidor. Nunca importar desde componentes de cliente. */
const emptyAsMissing = (value: unknown) => (value === "" ? undefined : value);
const optionalToken = z.preprocess(emptyAsMissing, z.string().min(32).optional());

export const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Edge Functions (`flowpilot-embed`). Si falta, se deduce de NEXT_PUBLIC_SUPABASE_URL.
  SUPABASE_EDGE_URL: z.preprocess(emptyAsMissing, z.url().optional()),
  // Obligatoria: nunca se elige proveedor de IA en silencio. Existen `simulated` y `local` (ADR-0012).
  AI_PROVIDER: z.enum(["simulated", "local", "openai", "anthropic"]),
  AI_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.8),
  OPENAI_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  FLOWPILOT_SERVICE_TOKEN: z.string().min(32),
  FLOWPILOT_SERVICE_TOKEN_PREVIOUS: optionalToken,
  FLOWPILOT_WORKER_TOKEN: optionalToken,
  FLOWPILOT_WORKER_TOKEN_PREVIOUS: optionalToken,
  // Token propio de la purga por retención: quien tenga el del worker no puede borrar (SECURITY RR-11).
  FLOWPILOT_MAINTENANCE_TOKEN: optionalToken,
  FLOWPILOT_MAINTENANCE_TOKEN_PREVIOUS: optionalToken,
  JOB_LOCK_TIMEOUT_S: z.coerce.number().int().positive().max(86400).default(900),
  NTFY_URL: z.preprocess(emptyAsMissing, z.url().optional()),
  FLOWPILOT_SECRETS_KEY: z.base64().refine((v) => Buffer.from(v, "base64").length === 32, "32 bytes en base64"),
  // Rotación con dos claves (SECURITY RR-9): la actual cifra con esta versión; la anterior (versión - 1) solo descifra.
  FLOWPILOT_SECRETS_KEY_VERSION: z.coerce.number().int().min(1).max(9999).default(1),
  FLOWPILOT_SECRETS_KEY_PREVIOUS: z.preprocess(
    emptyAsMissing,
    z.base64().refine((v) => Buffer.from(v, "base64").length === 32, "32 bytes en base64").optional(),
  ),
  WEBHOOK_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().max(10000).default(60),
  N8N_WEBHOOK_BASE_URL: z.url().default("http://localhost:5678"),
  WEBHOOK_MAX_FILE_MB: z.coerce.number().int().positive().max(50).default(10),
  WEBHOOK_TIMESTAMP_WINDOW_S: z.coerce.number().int().positive().max(3600).default(300),
}).superRefine((env, ctx) => {
  // Vercel rechaza cualquier cuerpo de más de 4,5 MB antes de que llegue a la función:
  // aceptar más arriba daría un error opaco en vez de nuestro 413 (ver docs/runbooks/desplegar.md).
  if (process.env.VERCEL && env.WEBHOOK_MAX_FILE_MB > 4) {
    ctx.addIssue({
      code: "custom",
      path: ["WEBHOOK_MAX_FILE_MB"],
      message: "En Vercel el máximo es 4 MB (límite de 4,5 MB por petición)",
    });
  }
  // `simulated` y `local` no salen a la red ni cuestan. `openai` y `anthropic` siguen bloqueados
  // mientras no haya clave y OK de gasto de Vidal (ADR-0009, ADR-0012 decisión 1).
  if (env.AI_PROVIDER !== "simulated" && env.AI_PROVIDER !== "local") {
    ctx.addIssue({ code: "custom", path: ["AI_PROVIDER"], message: "Proveedor no implementado todavía (ADR-0009)" });
  }
  if (env.FLOWPILOT_SECRETS_KEY_PREVIOUS !== undefined && env.FLOWPILOT_SECRETS_KEY_VERSION < 2) {
    ctx.addIssue({ code: "custom", path: ["FLOWPILOT_SECRETS_KEY_PREVIOUS"], message: "Exige FLOWPILOT_SECRETS_KEY_VERSION >= 2" });
  }
  if (env.FLOWPILOT_SECRETS_KEY_PREVIOUS !== undefined && env.FLOWPILOT_SECRETS_KEY_PREVIOUS === env.FLOWPILOT_SECRETS_KEY) {
    ctx.addIssue({ code: "custom", path: ["FLOWPILOT_SECRETS_KEY_PREVIOUS"], message: "Debe ser distinta de FLOWPILOT_SECRETS_KEY" });
  }
  if (
    env.FLOWPILOT_MAINTENANCE_TOKEN !== undefined &&
    (env.FLOWPILOT_MAINTENANCE_TOKEN === env.FLOWPILOT_SERVICE_TOKEN || env.FLOWPILOT_MAINTENANCE_TOKEN === env.FLOWPILOT_WORKER_TOKEN)
  ) {
    ctx.addIssue({ code: "custom", path: ["FLOWPILOT_MAINTENANCE_TOKEN"], message: "Debe ser distinto de los tokens de n8n y del worker" });
  }
  if (env.FLOWPILOT_WORKER_TOKEN === env.FLOWPILOT_SERVICE_TOKEN) {
    ctx.addIssue({ code: "custom", path: ["FLOWPILOT_WORKER_TOKEN"], message: "Debe ser distinto de FLOWPILOT_SERVICE_TOKEN" });
  }
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Valida el entorno; lanza un error con los nombres de las variables que fallan, nunca sus valores. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  return parseWith(serverEnvSchema, source);
}

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
