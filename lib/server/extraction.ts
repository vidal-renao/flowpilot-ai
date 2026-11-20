// © 2026 VIDAL ECOSYSTEM
// Paso extract (spec 003, ADR-0009): PDF desde Storage → proveedor → Zod → borrador y registro.
// Toda dependencia externa entra por `ExtractionDeps`, así los tests no tocan red ni base.
import "server-only";
import { providerFor } from "@/lib/ai";
import { doubtfulFields, invoiceExtraction, requiredConfidence, SCHEMA_VERSION } from "@/lib/ai/schema";
import type { AiProvider, ExtractionDiagnostic, ProviderName } from "@/lib/ai/types";
import { getServerEnv } from "@/lib/env";
import { createAdminClient, DOCUMENTS_BUCKET } from "@/lib/supabase/admin";
import type { Json, Locale } from "@/lib/supabase/database.types";

export type ExtractionStatus = "recorded" | "duplicate" | "blocked" | "stale" | "error";

type AiCallStatus = "ok" | "invalid_output" | "provider_error" | "blocked_no_consent";

export type AiCallRecord = {
  executionId: string;
  attempt: number;
  provider: ProviderName;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  status: AiCallStatus;
  errorCode: string | null;
};

export interface ExtractionStore {
  getExecution(id: string): Promise<{ workspaceId: string; documentId: string; status: string; attempt: number } | null>;
  hasExtractStep(executionId: string, attempt: number): Promise<boolean>;
  getStoragePath(documentId: string): Promise<string | null>;
  getWorkspace(id: string): Promise<{ locale: Locale; consentAt: string | null } | null>;
  downloadPdf(path: string): Promise<Uint8Array | null>;
  recordAiCall(call: AiCallRecord): Promise<void>;
  recordStep(step: { executionId: string; attempt: number }): Promise<string>;
  saveExtraction(draft: {
    executionId: string;
    attempt: number;
    kind: "factura";
    extracted: Json;
    confidence: number;
    diagnostic: ExtractionDiagnostic | null;
  }): Promise<string>;
}

export type ExtractionDeps = { store: ExtractionStore; provider: AiProvider; minConfidence: number };

const log = (message: string, executionId: string, attempt: number, code: string) =>
  console.error(`[extract] ${message}`, { executionId, attempt, code });

/** Proveedores que envían el documento fuera de Suiza y por tanto exigen consentimiento. */
const EXTERNAL_PROVIDERS = new Set<ProviderName>(["openai", "anthropic"]);

export async function runExtraction(
  input: { executionId: string; attempt: number },
  deps: ExtractionDeps = defaultDeps(),
): Promise<{ status: ExtractionStatus }> {
  const { executionId, attempt } = input;
  const { store, provider } = deps;

  const execution = await store.getExecution(executionId);
  if (!execution) return { status: "stale" };
  // Antes de gastar una llamada: un paso repetido no vuelve a llamar a la IA.
  if (await store.hasExtractStep(executionId, attempt)) return { status: "duplicate" };
  if (execution.status !== "en_curso" || execution.attempt !== attempt) return { status: "stale" };

  const workspace = await store.getWorkspace(execution.workspaceId);
  if (!workspace) return { status: "error" };

  const call = { executionId, attempt, provider: provider.name, inputTokens: 0, outputTokens: 0, costUsd: 0 };

  // nDSG (REQ-B3-08): sin consentimiento, nada sale hacia un proveedor externo.
  // `simulated` y `local` corren dentro de la propia aplicación y no envían nada fuera (ADR-0012, decisión 1).
  if (EXTERNAL_PROVIDERS.has(provider.name) && !workspace.consentAt) {
    await store.recordAiCall({ ...call, model: "none", durationMs: 0, status: "blocked_no_consent", errorCode: "no_consent" });
    const step = await store.recordStep({ executionId, attempt });
    return { status: step === "stale" ? "stale" : "blocked" };
  }

  const path = await store.getStoragePath(execution.documentId);
  const pdf = path ? await store.downloadPdf(path) : null;
  if (!pdf) {
    log("PDF no disponible", executionId, attempt, "storage_failed");
    return { status: "error" };
  }

  const started = Date.now();
  let result: Awaited<ReturnType<AiProvider["extractInvoice"]>>;
  try {
    result = await provider.extractInvoice(pdf, { locale: workspace.locale });
  } catch {
    log("proveedor falló", executionId, attempt, "provider_failed");
    await store.recordAiCall({ ...call, model: "unknown", durationMs: Date.now() - started, status: "provider_error", errorCode: "provider_failed" });
    return { status: "error" };
  }
  const usage = {
    ...call,
    model: result.usage.model,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    costUsd: result.usage.costUsd,
    durationMs: Date.now() - started,
  };

  const parsed = invoiceExtraction.safeParse(result.raw);
  if (!parsed.success) {
    log("salida no válida", executionId, attempt, "schema_mismatch");
    await store.recordAiCall({ ...usage, status: "invalid_output", errorCode: "schema_mismatch" });
    return { status: "error" };
  }
  await store.recordAiCall({ ...usage, status: "ok", errorCode: null });

  const extracted: Json = {
    ...parsed.data,
    provider: provider.name,
    model: result.usage.model,
    schema_version: SCHEMA_VERSION,
    doubtful: doubtfulFields(parsed.data, deps.minConfidence),
  };
  const saved = await store.saveExtraction({
    executionId,
    attempt,
    kind: "factura",
    extracted,
    confidence: requiredConfidence(parsed.data),
    diagnostic: result.diagnostic ?? null,
  });
  if (saved === "stale") return { status: "stale" };
  return { status: saved === "duplicate" ? "duplicate" : "recorded" };
}

function defaultDeps(): ExtractionDeps {
  const env = getServerEnv();
  return { store: supabaseStore(), provider: providerFor(env.AI_PROVIDER), minConfidence: env.AI_MIN_CONFIDENCE };
}

class StoreError extends Error {}

function check<T>(result: { data: T; error: { code?: string } | null }, operation: string): T {
  if (result.error) throw new StoreError(`${operation}: ${result.error.code ?? "error"}`);
  return result.data;
}

function required<T>(result: { data: T | null; error: { code?: string } | null }, operation: string): T {
  const data = check(result, operation);
  if (data === null) throw new StoreError(`${operation}: sin resultado`);
  return data;
}

function supabaseStore(): ExtractionStore {
  const admin = createAdminClient();
  return {
    async getExecution(id) {
      const row = check(await admin.from("executions").select("workspace_id, document_id, status, attempt").eq("id", id).maybeSingle(), "executions");
      return row && { workspaceId: row.workspace_id, documentId: row.document_id, status: row.status, attempt: row.attempt };
    },
    async hasExtractStep(executionId, attempt) {
      const row = check(
        await admin.from("execution_steps").select("id").eq("execution_id", executionId).eq("attempt", attempt).eq("step", "extract").maybeSingle(),
        "execution_steps",
      );
      return row !== null;
    },
    async getStoragePath(documentId) {
      const row = check(await admin.from("documents").select("storage_path").eq("id", documentId).maybeSingle(), "documents");
      return row?.storage_path ?? null;
    },
    async getWorkspace(id) {
      const row = check(await admin.from("workspaces").select("locale, ai_external_consent_at").eq("id", id).maybeSingle(), "workspaces");
      return row && { locale: row.locale, consentAt: row.ai_external_consent_at };
    },
    async downloadPdf(path) {
      const { data, error } = await admin.storage.from(DOCUMENTS_BUCKET).download(path);
      return error || !data ? null : new Uint8Array(await data.arrayBuffer());
    },
    async recordAiCall(c) {
      check(
        await admin.rpc("record_ai_call", {
          p_execution: c.executionId,
          p_attempt: c.attempt,
          p_provider: c.provider,
          p_model: c.model,
          p_input_tokens: c.inputTokens,
          p_output_tokens: c.outputTokens,
          p_cost_usd: c.costUsd,
          p_duration: c.durationMs,
          p_status: c.status,
          p_error: c.errorCode,
        }),
        "record_ai_call",
      );
    },
    async recordStep({ executionId, attempt }) {
      return required(
        await admin.rpc("record_step", { p_execution: executionId, p_attempt: attempt, p_step: "extract", p_status: "ok", p_duration: 0, p_error: null }),
        "record_step",
      );
    },
    async saveExtraction(d) {
      return required(
        await admin.rpc("save_extraction", {
          p_execution: d.executionId,
          p_attempt: d.attempt,
          p_kind: d.kind,
          p_extracted: d.extracted,
          p_confidence: d.confidence,
          p_diagnostic: d.diagnostic,
        }),
        "save_extraction",
      );
    },
  };
}
