// © 2026 VIDAL ECOSYSTEM
import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SERVICE_ROLE_KEY: "service_role_test",
  FLOWPILOT_SERVICE_TOKEN: "x".repeat(32),
  FLOWPILOT_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"),
  AI_PROVIDER: "simulated",
};

describe("parseServerEnv", () => {
  it("acepta un entorno mínimo y aplica valores por defecto", () => {
    const env = parseServerEnv(valid);
    expect(env.AI_PROVIDER).toBe("simulated");
    expect(env.WEBHOOK_MAX_FILE_MB).toBe(10);
    expect(env.WEBHOOK_TIMESTAMP_WINDOW_S).toBe(300);
  });

  it("rechaza un token de servicio corto", () => {
    expect(() => parseServerEnv({ ...valid, FLOWPILOT_SERVICE_TOKEN: "corto" })).toThrow(/FLOWPILOT_SERVICE_TOKEN/);
  });

  it("arranca sin las variables nuevas de B2 y con valores por defecto", () => {
    const env = parseServerEnv(valid);
    expect(env.FLOWPILOT_WORKER_TOKEN).toBeUndefined();
    expect(env.JOB_LOCK_TIMEOUT_S).toBe(900);
    expect(env.NTFY_URL).toBeUndefined();
  });

  it("trata las variables opcionales vacías como ausentes", () => {
    const env = parseServerEnv({ ...valid, FLOWPILOT_WORKER_TOKEN: "", FLOWPILOT_SERVICE_TOKEN_PREVIOUS: "", NTFY_URL: "" });
    expect(env.FLOWPILOT_WORKER_TOKEN).toBeUndefined();
    expect(env.FLOWPILOT_SERVICE_TOKEN_PREVIOUS).toBeUndefined();
    expect(env.NTFY_URL).toBeUndefined();
  });

  it("rechaza un token de worker corto", () => {
    expect(() => parseServerEnv({ ...valid, FLOWPILOT_WORKER_TOKEN: "corto" })).toThrow(/FLOWPILOT_WORKER_TOKEN/);
  });

  it("rechaza compartir token entre n8n y worker", () => {
    expect(() => parseServerEnv({ ...valid, FLOWPILOT_WORKER_TOKEN: valid.FLOWPILOT_SERVICE_TOKEN })).toThrow(/FLOWPILOT_WORKER_TOKEN/);
  });

  it("exige AI_PROVIDER: nunca se elige proveedor de IA en silencio", () => {
    expect(() => parseServerEnv({ ...valid, AI_PROVIDER: undefined })).toThrow(/AI_PROVIDER/);
  });

  it.each(["openai", "anthropic"])("rechaza %s mientras no esté implementado (ADR-0009)", (provider) => {
    expect(() => parseServerEnv({ ...valid, AI_PROVIDER: provider, OPENAI_API_KEY: "sk-x", ANTHROPIC_API_KEY: "sk-y" })).toThrow(/AI_PROVIDER/);
  });

  it("umbral de confianza: 0,8 por defecto y entre 0 y 1", () => {
    expect(parseServerEnv(valid).AI_MIN_CONFIDENCE).toBe(0.8);
    expect(parseServerEnv({ ...valid, AI_MIN_CONFIDENCE: "0.7" }).AI_MIN_CONFIDENCE).toBe(0.7);
    expect(() => parseServerEnv({ ...valid, AI_MIN_CONFIDENCE: "1.5" })).toThrow(/AI_MIN_CONFIDENCE/);
  });

  it("nunca incluye valores secretos en el mensaje de error", () => {
    const secret = "sk-secreto-que-no-debe-salir";
    try {
      parseServerEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: secret });
      expect.unreachable();
    } catch (error) {
      expect(error instanceof Error ? error.message : "").not.toContain(secret);
    }
  });
});

describe("parsePublicEnv", () => {
  it("exige URL y clave publicable", async () => {
    const { parsePublicEnv } = await import("@/lib/env");
    expect(() => parsePublicEnv({})).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: valid.NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k" }).NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe("k");
  });

  it("rotación de la clave de secretos: la anterior exige versión >= 2 y distinta de la actual", () => {
    const previous = Buffer.alloc(32, 9).toString("base64");
    expect(() => parseServerEnv({ ...valid, FLOWPILOT_SECRETS_KEY_PREVIOUS: previous })).toThrow(/FLOWPILOT_SECRETS_KEY_PREVIOUS/);
    expect(() =>
      parseServerEnv({ ...valid, FLOWPILOT_SECRETS_KEY_VERSION: "2", FLOWPILOT_SECRETS_KEY_PREVIOUS: valid.FLOWPILOT_SECRETS_KEY }),
    ).toThrow(/FLOWPILOT_SECRETS_KEY_PREVIOUS/);
    const env = parseServerEnv({ ...valid, FLOWPILOT_SECRETS_KEY_VERSION: "2", FLOWPILOT_SECRETS_KEY_PREVIOUS: previous });
    expect(env.FLOWPILOT_SECRETS_KEY_VERSION).toBe(2);
    expect(parseServerEnv(valid).FLOWPILOT_SECRETS_KEY_VERSION).toBe(1);
  });

  it("el token de mantenimiento debe ser distinto del de n8n y del worker", () => {
    expect(() => parseServerEnv({ ...valid, FLOWPILOT_MAINTENANCE_TOKEN: valid.FLOWPILOT_SERVICE_TOKEN })).toThrow(
      /FLOWPILOT_MAINTENANCE_TOKEN/,
    );
    expect(parseServerEnv({ ...valid, FLOWPILOT_MAINTENANCE_TOKEN: "m".repeat(32) }).FLOWPILOT_MAINTENANCE_TOKEN).toBe("m".repeat(32));
  });
});
