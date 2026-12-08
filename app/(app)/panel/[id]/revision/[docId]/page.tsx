// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { AppIntlProvider } from "@/i18n/provider";
import { workspaceLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { effectiveInvoice, isSimulated } from "@/lib/review/corrections";
import { ruleMessage, type RuleMessageLookup } from "@/lib/review/messages";
import { suggestCategory, type CategorySuggestion } from "@/lib/server/embeddings";
import { APPROVE_REASONS, REJECT_REASONS, type ApproveReason, type RejectReason } from "@/lib/server/review";
import { createClient } from "@/lib/supabase/server";
import { validationResult } from "@/lib/validation/schema";
import { CATEGORY_MAX_LENGTH } from "../category";
import { ReviewForm } from "./review-form";

/**
 * Las propuestas de categoría nunca pueden retrasar la revisión (B11): si la base tarda más
 * que esto, el formulario se queda sin propuestas y se puede corregir, aprobar y rechazar igual.
 */
const PROPOSALS_TIMEOUT_MS = 3_000;

function categoryProposals(actorId: string, documentId: string): Promise<CategorySuggestion[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<CategorySuggestion[]>((resolve) => {
    timer = setTimeout(() => resolve([]), PROPOSALS_TIMEOUT_MS);
  });
  // `suggestCategory` ya no lanza; el `catch` es el último seguro para que la promesa
  // que viaja al cliente no pueda romper el formulario.
  return Promise.race([suggestCategory(actorId, documentId).catch(() => []), late]).finally(() => clearTimeout(timer));
}

export async function generateMetadata({ params }: PageProps<"/panel/[id]/revision/[docId]">): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations({ locale: await workspaceLocale(id), namespace: "revisionDoc" });
  return { title: t("titulo") };
}

export default function ReviewDocumentPage({ params }: PageProps<"/panel/[id]/revision/[docId]">) {
  return (
    <Suspense fallback={<main className="flex w-full flex-1 flex-col gap-4 p-6" aria-busy="true" />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(docId).success) notFound();
  const user = await requireUser();
  const locale = await workspaceLocale(id);
  const [t, tReglas] = await Promise.all([
    getTranslations({ locale, namespace: "revisionDoc" }),
    getTranslations({ locale, namespace: "reglas" }),
  ]);
  const supabase = await createClient();
  const [{ data: doc, error }, { data: role }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, workspace_id, original_name, status, extracted, reviewed, validation, review_version, category, extraction_diagnostic")
      .eq("id", docId)
      .eq("workspace_id", id)
      .maybeSingle(),
    supabase.rpc("has_role", { ws: id, roles: ["owner", "editor", "reviewer"] }),
  ]);
  if (error) throw new Error(`documents: ${error.code}`);
  if (!doc) notFound();

  const lookup: RuleMessageLookup = (code, status) => tReglas(`${code}.${status}`);

  const data = effectiveInvoice(doc.extracted, doc.reviewed);
  const validation = validationResult.safeParse(doc.validation);
  const rules = validation.success ? validation.data.rules.filter((r) => r.status !== "ok") : [];
  const values = Object.fromEntries(
    Object.entries(data ?? {}).map(([key, field]) => [key, field.value === null || Array.isArray(field.value) ? "" : String(field.value)]),
  );
  const doubtful = Object.entries(data ?? {})
    .filter(([, field]) => field.confidence < 0.8)
    .map(([key]) => key);

  // Explícito a propósito: si `REJECT_REASONS` gana un motivo, esto deja de compilar.
  const rejectLabels: Record<RejectReason, string> = {
    duplicado: t("rechazo.motivos.duplicado"),
    datos_incorrectos: t("rechazo.motivos.datos_incorrectos"),
    no_es_factura: t("rechazo.motivos.no_es_factura"),
    fraude_sospechado: t("rechazo.motivos.fraude_sospechado"),
    otro: t("rechazo.motivos.otro"),
  };
  // Los valores y su orden salen de `REJECT_REASONS`, que es lo que valida la Server Action.
  const rejectReasons = (Object.keys(REJECT_REASONS) as RejectReason[]).map((value) => ({ value, label: rejectLabels[value] }));

  const approveLabels: Record<ApproveReason, string> = {
    cambio_cuenta_confirmado: t("conErrores.motivos.cambio_cuenta_confirmado"),
    diferencia_aceptada: t("conErrores.motivos.diferencia_aceptada"),
    no_es_duplicado: t("conErrores.motivos.no_es_duplicado"),
    documento_comprobado: t("conErrores.motivos.documento_comprobado"),
    otro: t("conErrores.motivos.otro"),
  };
  const approveReasons = APPROVE_REASONS.map((value) => ({ value, label: approveLabels[value] }));

  return (
    <main lang={locale} className="flex w-full flex-1 flex-col gap-4 p-6">
      <Link href={`/panel/${id}/revision`} className="text-sm text-muted underline">{t("volver")}</Link>
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold">{doc.original_name}</h1>
        <a href={`/api/documents/${doc.id}/pdf`} target="_blank" rel="noopener noreferrer" className="text-sm underline">
          {t("abrirPdf")}
        </a>
      </div>
      {isSimulated(doc.extracted) ? (
        <p role="note" className="rounded-md border border-warn-line bg-warn-bg p-2 text-sm text-warn-fg">
          {t("simulado")}
        </p>
      ) : null}
      {doc.extraction_diagnostic === "no_text_layer" ? (
        <p role="note" className="rounded-md border border-line-strong bg-surface-muted p-2 text-sm text-foreground">
          {t("sinTextoLegible")}
        </p>
      ) : null}
      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-2">
        <iframe
          title={t("pdfTitulo", { nombre: doc.original_name })}
          src={`/api/documents/${doc.id}/pdf?inline=1`}
          className="h-[80vh] w-full rounded-md border border-line"
        />
        <div className="flex flex-col gap-4">
          {rules.length > 0 ? (
            <ul className="flex flex-col gap-2" aria-label={t("reglas")}>
              {rules.map((rule) => (
                <li
                  key={rule.code}
                  className={`rounded-md p-2 text-sm ${rule.status === "fail" ? "bg-danger-bg text-danger-fg" : "bg-warn-bg text-warn-fg"}`}
                >
                  <strong>{rule.status === "fail" ? t("error") : t("aviso")}:</strong> {ruleMessage(rule, lookup)}
                </li>
              ))}
            </ul>
          ) : validation.success ? (
            <p className="rounded-md bg-success-bg p-2 text-sm text-success-fg">{t("todoBien")}</p>
          ) : null}
          {doc.status !== "revision" ? (
            <p className="text-sm text-muted">{t("fueraDeRevision")}</p>
          ) : !role ? (
            <p className="text-sm text-muted">{t("sinPermiso")}</p>
          ) : (
            <AppIntlProvider locale={locale}>
              <ReviewForm
                canEdit={data !== null}
                workspaceId={id}
                documentId={doc.id}
                version={doc.review_version}
                values={values}
                doubtful={doubtful}
                fails={rules.filter((r) => r.status === "fail").map((r) => ({ code: r.code, message: ruleMessage(r, lookup) }))}
                rejectReasons={rejectReasons}
                approveReasons={approveReasons}
                category={doc.category ?? ""}
                categoryMaxLength={CATEGORY_MAX_LENGTH}
                categoryProposals={categoryProposals(user.id, doc.id)}
              />
            </AppIntlProvider>
          )}
        </div>
      </div>
    </main>
  );
}
