// © 2026 VIDAL ECOSYSTEM
// Revisión humana (spec 005, ADR-0011). Las reglas se recalculan aquí, en el servidor, y la base
// solo acepta decisiones desde `service_role`: el navegador no puede falsear el resultado.
import type { RuleResult } from "@/lib/validation/schema";
import "server-only";
import { after } from "next/server";
import { getServerEnv } from "@/lib/env";
import { applyCorrections, effectiveInvoice, parseCorrections, type EditableField } from "@/lib/review/corrections";
import { embedDocument } from "@/lib/server/embeddings";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { validateInvoice } from "@/lib/validation/rules";

export const REJECT_REASONS = {
  duplicado: "Duplicado",
  datos_incorrectos: "Datos incorrectos",
  no_es_factura: "No es una factura",
  fraude_sospechado: "Sospecha de fraude",
  otro: "Otro",
} as const;
export type RejectReason = keyof typeof REJECT_REASONS;

/** Motivos de aprobar con errores. La misma lista está en `flowpilot.review_document`. */
export const APPROVE_REASONS = [
  "cambio_cuenta_confirmado",
  "diferencia_aceptada",
  "no_es_duplicado",
  "documento_comprobado",
  "otro",
] as const;
export type ApproveReason = (typeof APPROVE_REASONS)[number];

type ReviewArgs = {
  actorId: string;
  documentId: string;
  version: number;
  reviewed: Json;
  validation: Json;
  confirmed: string[];
  reason: ApproveReason | null;
  approve: boolean;
};

export interface ReviewStore {
  /** Con la sesión del usuario: null si no existe o no es miembro (RLS). */
  getDocument(documentId: string): Promise<{ extracted: Json | null; reviewed: Json | null } | null>;
  getContext(documentId: string): Promise<{ duplicate: boolean; iban_changed: boolean }>;
  review(args: ReviewArgs): Promise<string>;
  reject(args: { actorId: string; documentId: string; version: number; reason: RejectReason }): Promise<string>;
}

export type ReviewResult =
  | { status: "saved" | "approved" | "conflict" | "not_found" | "no_data" }
  | { status: "unconfirmed_errors"; fails: RuleResult["code"][] }
  | { status: "invalid_fields"; fields: EditableField[] };

type Deps = { store: ReviewStore; today: string; minConfidence: number; afterApproval: (documentId: string) => void };

export async function saveReview(
  input: {
    actorId: string;
    documentId: string;
    version: number;
    form: Record<string, string | undefined>;
    confirmed: string[];
    reason: ApproveReason | null;
    approve: boolean;
  },
  deps: Deps = defaultDeps(),
): Promise<ReviewResult> {
  const doc = await deps.store.getDocument(input.documentId);
  if (!doc) return { status: "not_found" };
  const base = effectiveInvoice(doc.extracted, doc.reviewed);
  if (!base) return { status: "no_data" };

  const corrections = parseCorrections(input.form);
  if (!corrections.ok) return { status: "invalid_fields", fields: corrections.fields };
  const fixed = applyCorrections(base, corrections.values);

  const context = await deps.store.getContext(input.documentId);
  const validation = validateInvoice(fixed, {
    duplicate: context.duplicate,
    ibanChanged: context.iban_changed,
    today: deps.today,
    minConfidence: deps.minConfidence,
  });

  const fails = validation.rules.filter((r) => r.status === "fail").map((r) => r.code);
  // Las confirmaciones solo cuentan al aprobar y sobre errores que sigan ahí tras corregir;
  // aprobar con ellas exige un motivo.
  const confirmed = input.approve ? input.confirmed.filter((code) => fails.some((fail) => fail === code)) : [];
  if (confirmed.length > 0 && !input.reason) return { status: "unconfirmed_errors", fails };

  const result = await deps.store.review({
    actorId: input.actorId,
    documentId: input.documentId,
    version: input.version,
    reviewed: fixed,
    validation,
    confirmed,
    reason: confirmed.length > 0 ? input.reason : null,
    approve: input.approve,
  });
  if (result === "unconfirmed_errors") {
    return { status: "unconfirmed_errors", fails };
  }
  if (result === "approved") {
    // El embedding se genera tras aprobar (B11). Un fallo aquí no convierte una aprobación buena en error.
    try {
      deps.afterApproval(input.documentId);
    } catch {
      console.error("[review] embedding no encolado", { documentId: input.documentId, code: "schedule_failed" });
    }
  }
  if (result === "saved" || result === "approved" || result === "conflict" || result === "not_found") return { status: result };
  throw new Error("Respuesta inesperada de review_document");
}

export async function rejectReview(
  input: { actorId: string; documentId: string; version: number; reason: RejectReason },
  store: ReviewStore = supabaseStore(),
): Promise<{ status: "rejected" | "conflict" | "not_found" }> {
  const result = await store.reject(input);
  if (result === "rejected" || result === "conflict" || result === "not_found") return { status: result };
  throw new Error("Respuesta inesperada de reject_document");
}

function defaultDeps(): Deps {
  return {
    store: supabaseStore(),
    today: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }),
    minConfidence: getServerEnv().AI_MIN_CONFIDENCE,
    afterApproval: scheduleEmbedding,
  };
}

/** Después de responder al usuario: `embedDocument` no lanza nunca y el vector no es obligatorio. */
function scheduleEmbedding(documentId: string): void {
  const run = () => {
    void embedDocument(documentId);
  };
  try {
    after(run);
  } catch {
    run(); // Fuera de una petición (worker, script): se lanza y se olvida.
  }
}

class StoreError extends Error {}

function supabaseStore(): ReviewStore {
  return {
    async getDocument(documentId) {
      const supabase = await createClient();
      const { data, error } = await supabase.from("documents").select("extracted, reviewed").eq("id", documentId).maybeSingle();
      if (error) throw new StoreError(`documents: ${error.code}`);
      return data;
    },
    async getContext(documentId) {
      const admin = createAdminClient();
      const execution = await admin
        .from("executions")
        .select("id")
        .eq("document_id", documentId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (execution.error || !execution.data) throw new StoreError("executions: sin ejecución");
      const { data, error } = await admin.rpc("validation_context", { p_execution: execution.data.id });
      if (error || !data[0]) throw new StoreError(`validation_context: ${error?.code ?? "sin filas"}`);
      return data[0];
    },
    async review(a) {
      const { data, error } = await createAdminClient().rpc("review_document", {
        p_actor: a.actorId,
        p_document: a.documentId,
        p_version: a.version,
        p_reviewed: a.reviewed,
        p_validation: a.validation,
        p_confirmed: a.confirmed,
        p_reason: a.reason,
        p_approve: a.approve,
      });
      if (error || data === null) throw new StoreError(`review_document: ${error?.code ?? "sin resultado"}`);
      return data;
    },
    async reject(a) {
      const { data, error } = await createAdminClient().rpc("reject_document", {
        p_actor: a.actorId,
        p_document: a.documentId,
        p_version: a.version,
        p_reason: a.reason,
      });
      if (error || data === null) throw new StoreError(`reject_document: ${error?.code ?? "sin resultado"}`);
      return data;
    },
  };
}
