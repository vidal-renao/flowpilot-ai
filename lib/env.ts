// © 2026 VIDAL ECOSYSTEM
import { z } from "zod";

/** Variables de entorno del servidor. Nunca importar desde componentes de cliente. */
export const serverEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  AI_DEFAULT_PROVIDER: z.enum(["openai", "anthropic"]).default("openai"),
  OPENAI_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  FLOWPILOT_SERVICE_TOKEN: z.string().min(32),
  N8N_WEBHOOK_BASE_URL: z.url().default("http://localhost:5678"),
  WEBHOOK_MAX_FILE_MB: z.coerce.number().int().positive().max(50).default(10),
  WEBHOOK_TIMESTAMP_WINDOW_S: z.coerce.number().int().positive().max(3600).default(300),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Valida el entorno; lanza un error con los nombres de las variables que fallan, nunca sus valores. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Variables de entorno inválidas o ausentes: ${keys.join(", ")}`);
  }
  return result.data;
}

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
