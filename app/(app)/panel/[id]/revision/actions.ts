// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { EDITABLE_FIELDS } from "@/lib/review/corrections";
import { REJECT_REASONS, rejectReview, saveReview, type RejectReason } from "@/lib/server/review";
import { RULE_CODES } from "@/lib/validation/schema";

export type ReviewState = { error?: string; fields?: string[]; fails?: string[]; saved?: boolean };

const base = z.object({ workspaceId: z.uuid(), documentId: z.uuid(), version: z.coerce.number().int().min(0) });

const FIELD_LABELS: Record<string, string> = {
  supplier_name: "Proveedor",
  supplier_vat_id: "Número CHE",
  invoice_number: "Número de factura",
  invoice_date: "Fecha",
  due_date: "Vencimiento",
  currency: "Moneda",
  net_amount: "Neto",
  vat_rate: "Tipo de IVA",
  vat_amount: "IVA",
  total_amount: "Total",
  iban: "IBAN",
};

function paths(workspaceId: string, documentId: string) {
  revalidatePath(`/panel/${workspaceId}/revision`);
  revalidatePath(`/panel/${workspaceId}/revision/${documentId}`);
  revalidatePath(`/panel/${workspaceId}/documentos`);
}

export async function reviewAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await requireUser();
  const ids = base.safeParse(Object.fromEntries(formData));
  if (!ids.success) return { error: "Solicitud no válida. Recarga la página." };
  const approve = formData.get("intent") === "approve";
  const confirmed = formData
    .getAll("confirmed")
    .filter((c): c is string => typeof c === "string" && (RULE_CODES as readonly string[]).includes(c));
  const reason = String(formData.get("reason") ?? "").trim() || null;

  const form: Record<string, string> = {};
  for (const field of EDITABLE_FIELDS) {
    const value = formData.get(field);
    if (typeof value === "string") form[field] = value;
  }

  const result = await saveReview({
    actorId: user.id,
    documentId: ids.data.documentId,
    version: ids.data.version,
    form,
    confirmed,
    reason,
    approve,
  });

  switch (result.status) {
    case "approved":
      paths(ids.data.workspaceId, ids.data.documentId);
      redirect(`/panel/${ids.data.workspaceId}/revision`);
    case "saved":
      paths(ids.data.workspaceId, ids.data.documentId);
      return { saved: true };
    case "invalid_fields":
      return { error: `Revisa estos campos: ${result.fields.map((f) => FIELD_LABELS[f] ?? f).join(", ")}.`, fields: result.fields };
    case "unconfirmed_errors":
      return { error: "Hay errores sin confirmar. Marca cada uno y escribe un motivo, o corrige los datos.", fails: result.fails };
    case "conflict":
      return { error: "Otra persona ha cambiado este documento. Recarga la página para ver la versión actual." };
    case "no_data":
      return { error: "Este documento no tiene datos extraídos. Recházalo o espera a que se procese." };
    case "not_found":
      return { error: "No encuentro este documento o no tienes acceso." };
  }
}

const rejectSchema = base.extend({ reason: z.enum(Object.keys(REJECT_REASONS) as [RejectReason, ...RejectReason[]]) });

export async function rejectAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await requireUser();
  const parsed = rejectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Elige un motivo de rechazo." };
  const result = await rejectReview({
    actorId: user.id,
    documentId: parsed.data.documentId,
    version: parsed.data.version,
    reason: parsed.data.reason,
  });
  if (result.status === "rejected") {
    paths(parsed.data.workspaceId, parsed.data.documentId);
    redirect(`/panel/${parsed.data.workspaceId}/revision`);
  }
  return {
    error: result.status === "conflict" ? "Otra persona ha cambiado este documento. Recarga la página." : "No encuentro este documento o no tienes acceso.",
  };
}
