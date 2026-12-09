// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { workspaceLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { EDITABLE_FIELDS } from "@/lib/review/corrections";
import { ruleMessage } from "@/lib/review/messages";
import { APPROVE_REASONS, REJECT_REASONS, rejectReview, saveReview, type RejectReason } from "@/lib/server/review";
import { RULE_CODES } from "@/lib/validation/schema";
import { applyCategory, CATEGORY_MAX_LENGTH } from "./category";

export type ReviewState = {
  error?: string;
  fields?: string[];
  /** Errores tras corregir: puede haberlos nuevos, que la página aún no muestra. */
  fails?: { code: string; message: string }[];
  saved?: boolean;
};

const base = z.object({ workspaceId: z.uuid(), documentId: z.uuid(), version: z.coerce.number().int().min(0) });

/** Los mensajes de la acción salen en el idioma del espacio de trabajo, no en el del navegador. */
async function messages(workspaceId: string) {
  const locale = await workspaceLocale(workspaceId);
  const [t, tCampos, tReglas] = await Promise.all([
    getTranslations({ locale, namespace: "revisionDoc" }),
    getTranslations({ locale, namespace: "campos" }),
    getTranslations({ locale, namespace: "reglas" }),
  ]);
  return { t, tCampos, tReglas };
}

function paths(workspaceId: string, documentId: string) {
  revalidatePath(`/panel/${workspaceId}/revision`);
  revalidatePath(`/panel/${workspaceId}/revision/${documentId}`);
  revalidatePath(`/panel/${workspaceId}/documentos`);
}

export async function reviewAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await requireUser();
  const ids = base.safeParse(Object.fromEntries(formData));
  if (!ids.success) {
    // Sin espacio de trabajo fiable: se usa el idioma por defecto de la aplicación.
    const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: "revisionDoc" });
    return { error: t("errores.solicitud") };
  }
  const { t, tCampos, tReglas } = await messages(ids.data.workspaceId);
  const approve = formData.get("intent") === "approve";
  const confirmed = formData
    .getAll("confirmed")
    .filter((c): c is string => typeof c === "string" && (RULE_CODES as readonly string[]).includes(c));
  const reason = z.enum(APPROVE_REASONS).safeParse(formData.get("approveReason")).data ?? null;

  const form: Record<string, string> = {};
  for (const field of EDITABLE_FIELDS) {
    const value = formData.get(field);
    if (typeof value === "string") form[field] = value;
  }

  // La categoría se guarda antes de la revisión y en su propia función (B11): si la base la
  // rechaza, no se aprueba nada. Sin campo en el formulario no se toca la categoría guardada.
  const rawCategory = formData.get("category");
  if (typeof rawCategory === "string") {
    const category = await applyCategory({
      actorId: user.id,
      documentId: ids.data.documentId,
      category: rawCategory,
    });
    if (category.status === "too_long") return { error: t("errores.categoriaLarga", { maximo: CATEGORY_MAX_LENGTH }) };
    if (category.status === "conflict") return { error: t("errores.categoriaConflicto") };
    if (category.status === "not_found") return { error: t("errores.noEncontrado") };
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
      return {
        error: t("errores.campos", { campos: result.fields.map((f) => tCampos(f)).join(", ") }),
        fields: result.fields,
      };
    case "unconfirmed_errors":
      return {
        error: t("errores.sinConfirmar"),
        fails: result.fails.map((code) => ({
          code,
          message: ruleMessage({ code, status: "fail", field: null }, (c, status) => tReglas(`${c}.${status}`)),
        })),
      };
    case "conflict":
      return { error: t("errores.conflicto") };
    case "no_data":
      return { error: t("errores.sinDatos") };
    case "not_found":
      return { error: t("errores.noEncontrado") };
  }
}

const rejectSchema = base.extend({ reason: z.enum(Object.keys(REJECT_REASONS) as [RejectReason, ...RejectReason[]]) });

export async function rejectAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await requireUser();
  const parsed = rejectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const workspaceId = z.uuid().safeParse(formData.get("workspaceId"));
    const t = workspaceId.success
      ? (await messages(workspaceId.data)).t
      : await getTranslations({ locale: DEFAULT_LOCALE, namespace: "revisionDoc" });
    return { error: t("errores.motivo") };
  }
  const { t } = await messages(parsed.data.workspaceId);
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
  return { error: result.status === "conflict" ? t("errores.conflictoCorto") : t("errores.noEncontrado") };
}
