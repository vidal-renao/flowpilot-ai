// © 2026 VIDAL ECOSYSTEM
// Paso validate (spec 004, ADR-0010): borrador → contexto del espacio → reglas puras → guardado y revisión.
import "server-only";
import { invoiceExtraction } from "@/lib/ai/schema";
import { getServerEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { validateInvoice } from "@/lib/validation/rules";
import { VALIDATION_SCHEMA_VERSION, validationResult } from "@/lib/validation/schema";

export type ValidationStatus = "finished" | "duplicate" | "stale" | "error";

export interface ValidationStore {
  /** `undefined` si la ejecución no existe; `extracted: null` si no hay borrador. */
  getDraft(executionId: string): Promise<{ extracted: Json | null } | undefined>;
  getContext(executionId: string): Promise<{ duplicate: boolean; iban_changed: boolean } | null>;
  saveValidation(input: { executionId: string; attempt: number; validation: Json }): Promise<string>;
}

export type ValidationDeps = { store: ValidationStore; today: string; minConfidence: number };

/** Metadatos que B3 añade al borrador y que no forman parte del esquema de factura. */
const META_KEYS = new Set(["provider", "model", "schema_version", "doubtful"]);

function invoiceFields(extracted: Json): Record<string, Json | undefined> | null {
  if (typeof extracted !== "object" || extracted === null || Array.isArray(extracted)) return null;
  return Object.fromEntries(Object.entries(extracted).filter(([key]) => !META_KEYS.has(key)));
}

export async function runValidation(
  input: { executionId: string; attempt: number },
  deps: ValidationDeps = defaultDeps(),
): Promise<{ status: ValidationStatus }> {
  const { executionId, attempt } = input;
  const draft = await deps.store.getDraft(executionId);
  if (!draft) return { status: "stale" };

  let validation: Json;
  if (draft.extracted === null) {
    // REQ-B4-03: sin borrador (p. ej. bloqueado por consentimiento) no hay nada que validar.
    validation = { schema_version: VALIDATION_SCHEMA_VERSION, skipped: "no_data", auto_approvable: false };
  } else {
    const parsed = invoiceExtraction.safeParse(invoiceFields(draft.extracted));
    if (!parsed.success) {
      console.error("[validate] borrador no válido", { executionId, attempt, code: "draft_invalid" });
      return { status: "error" };
    }
    const context = await deps.store.getContext(executionId);
    if (!context) return { status: "stale" };

    const result = validationResult.safeParse(
      validateInvoice(parsed.data, {
        duplicate: context.duplicate,
        ibanChanged: context.iban_changed,
        today: deps.today,
        minConfidence: deps.minConfidence,
      }),
    );
    if (!result.success) {
      console.error("[validate] resultado no válido", { executionId, attempt, code: "result_invalid" });
      return { status: "error" };
    }
    validation = result.data;
  }

  const saved = await deps.store.saveValidation({ executionId, attempt, validation });
  if (saved === "finished" || saved === "duplicate") return { status: saved };
  return { status: "stale" };
}

function defaultDeps(): ValidationDeps {
  return {
    store: supabaseStore(),
    today: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }),
    minConfidence: getServerEnv().AI_MIN_CONFIDENCE,
  };
}

class StoreError extends Error {}

function supabaseStore(): ValidationStore {
  const admin = createAdminClient();
  return {
    async getDraft(executionId) {
      const execution = await admin.from("executions").select("document_id").eq("id", executionId).maybeSingle();
      if (execution.error) throw new StoreError(`executions: ${execution.error.code}`);
      if (!execution.data) return undefined;
      const document = await admin.from("documents").select("extracted").eq("id", execution.data.document_id).maybeSingle();
      if (document.error) throw new StoreError(`documents: ${document.error.code}`);
      return document.data ? { extracted: document.data.extracted } : undefined;
    },
    async getContext(executionId) {
      const { data, error } = await admin.rpc("validation_context", { p_execution: executionId });
      if (error) throw new StoreError(`validation_context: ${error.code}`);
      return data[0] ?? null;
    },
    async saveValidation({ executionId, attempt, validation }) {
      const { data, error } = await admin.rpc("save_validation", {
        p_execution: executionId,
        p_attempt: attempt,
        p_validation: validation,
        p_duration: 0,
      });
      if (error || data === null) throw new StoreError(`save_validation: ${error?.code ?? "sin resultado"}`);
      return data;
    },
  };
}
