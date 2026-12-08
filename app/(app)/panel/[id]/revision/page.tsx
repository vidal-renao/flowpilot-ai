// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { workspaceLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { effectiveInvoice, isSimulated } from "@/lib/review/corrections";
import { createClient } from "@/lib/supabase/server";
import { validationResult } from "@/lib/validation/schema";

export async function generateMetadata({ params }: PageProps<"/panel/[id]/revision">): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations({ locale: await workspaceLocale(id), namespace: "revision" });
  return { title: t("titulo") };
}

export default function ReviewInboxPage({ params }: PageProps<"/panel/[id]/revision">) {
  return (
    <Suspense fallback={<main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-8" aria-busy="true" />}>
      <Inbox params={params} />
    </Suspense>
  );
}

/** Resumen de la validación sin texto: la pantalla decide cómo se dice en cada idioma. */
type RuleSummary =
  | { kind: "sinTexto" | "sinValidar" | "ilegible" | "listo" }
  | { kind: "errores" | "avisos"; total: number };

/**
 * Spec 006 (decisión de Vidal 2026-11-20): un documento sin capa de texto se marca aparte, antes
 * de mirar las reglas de validación — no tiene sentido mostrar "errores" cuando no se pudo leer
 * nada del PDF.
 */
function summarise(validation: unknown, diagnostic: "no_text_layer" | null): RuleSummary {
  if (diagnostic === "no_text_layer") return { kind: "sinTexto" };
  const parsed = validationResult.safeParse(validation);
  if (!parsed.success) return { kind: validation == null ? "sinValidar" : "ilegible" };
  const fails = parsed.data.rules.filter((r) => r.status === "fail").length;
  const warns = parsed.data.rules.filter((r) => r.status === "warn").length;
  if (fails > 0) return { kind: "errores", total: fails };
  if (warns > 0) return { kind: "avisos", total: warns };
  return { kind: "listo" };
}

const SUMMARY_CLASS: Record<RuleSummary["kind"], string> = {
  sinTexto: "bg-surface-muted",
  sinValidar: "bg-surface-muted",
  ilegible: "bg-surface-muted",
  errores: "bg-danger-strong text-danger-fg",
  avisos: "bg-warn-strong text-warn-fg",
  listo: "bg-success-strong text-success-fg",
};

async function Inbox({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireUser();
  const locale = await workspaceLocale(id);
  const [t, tc, format] = await Promise.all([
    getTranslations({ locale, namespace: "revision" }),
    getTranslations({ locale, namespace: "comun" }),
    getFormatter({ locale }),
  ]);
  const supabase = await createClient();
  const [{ data: ws }, { data: docs, error }, { data: canExport }] = await Promise.all([
    supabase.from("workspaces").select("id, name").eq("id", id).maybeSingle(),
    supabase
      .from("documents")
      .select("id, original_name, created_at, extracted, reviewed, confidence, validation, category, extraction_diagnostic")
      .eq("workspace_id", id)
      .eq("status", "revision")
      .order("created_at", { ascending: true })
      .limit(200),
    // Mismo control que en /panel/[id]: solo owner/editor pueden exportar (RPC `has_role`, repetido en el servidor).
    supabase.rpc("has_role", { ws: id, roles: ["owner", "editor"] }),
  ]);
  if (!ws) notFound();
  // Un fallo de lectura no debe parecer una bandeja vacía.
  if (error) throw new Error(`documents: ${error.code}`);

  const money = (value: number) => format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <main lang={locale} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-8">
      <Link href={`/panel/${ws.id}`} className="text-sm text-muted underline">{tc("volverA", { nombre: ws.name })}</Link>
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
        <div className="flex items-baseline gap-4">
          <span className="text-sm text-subtle">{t("pendientes", { total: docs?.length ?? 0 })}</span>
          {canExport ? (
            <a href={`/api/exports/${ws.id}/csv`} className="text-sm underline" download>
              {t("csv")}
            </a>
          ) : null}
        </div>
      </div>
      {!docs || docs.length === 0 ? (
        <p className="text-muted">{t("vacio")}</p>
      ) : (
        <div className="overflow-x-auto">
        <table className="w-full text-left text-sm [&_td]:px-3 [&_td:first-child]:pl-0 [&_th]:px-3 [&_th:first-child]:pl-0">
          <thead className="border-b border-line text-subtle">
            <tr>
              <th className="py-2">{t("columnas.proveedor")}</th>
              <th>{t("columnas.numero")}</th>
              <th className="text-right">{t("columnas.total")}</th>
              <th className="text-right">{t("columnas.confianza")}</th>
              <th>{t("columnas.categoria")}</th>
              <th>{t("columnas.estado")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {docs.map((d) => {
              const data = effectiveInvoice(d.extracted, d.reviewed);
              const state = summarise(d.validation, d.extraction_diagnostic);
              const name = data?.supplier_name.value ?? d.original_name;
              return (
                <tr key={d.id}>
                  <td className="py-2">
                    <Link href={`/panel/${ws.id}/revision/${d.id}`} className="underline">
                      {name}
                    </Link>
                    {/* `simulado` aquí es el marcador que escribe el proveedor simulado en el nombre, no texto de interfaz. */}
                    {isSimulated(d.extracted) && !name.includes("simulado") ? (
                      <span className="ml-2 text-xs text-subtle">{t("simulado")}</span>
                    ) : null}
                  </td>
                  <td>{data?.invoice_number.value ?? tc("vacio")}</td>
                  <td className="text-right tabular-nums">
                    {data?.total_amount.value != null
                      ? t("importe", { moneda: data.currency.value ?? "", importe: money(data.total_amount.value) })
                      : tc("vacio")}
                  </td>
                  <td className="text-right tabular-nums">
                    {d.confidence != null ? format.number(d.confidence, { style: "percent", maximumFractionDigits: 0 }) : tc("vacio")}
                  </td>
                  <td>{d.category ?? tc("vacio")}</td>
                  <td>
                    <span className={`rounded-full px-2 py-1 text-xs ${SUMMARY_CLASS[state.kind]}`}>
                      {state.kind === "errores" || state.kind === "avisos"
                        ? t(`resumen.${state.kind}`, { total: state.total })
                        : t(`resumen.${state.kind}`)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
    </main>
  );
}
