// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { workspaceLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { DocumentStatus } from "@/lib/supabase/database.types";

export async function generateMetadata({ params }: PageProps<"/panel/[id]/documentos">): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations({ locale: await workspaceLocale(id), namespace: "documentos" });
  return { title: t("titulo") };
}

const STATUS_CLASS: Record<DocumentStatus, string> = {
  recibido: "bg-surface-muted",
  extrayendo: "bg-info-strong",
  revision: "bg-warn-strong",
  aprobado: "bg-success-strong",
  rechazado: "bg-danger-strong",
  fallido: "bg-danger-strong",
};

export default function DocumentsPage({ params }: PageProps<"/panel/[id]/documentos">) {
  return (
    <Suspense fallback={<main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8" aria-busy="true" />}>
      <DocumentList params={params} />
    </Suspense>
  );
}

async function DocumentList({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireUser();
  const locale = await workspaceLocale(id);
  const [t, tc, format] = await Promise.all([
    getTranslations({ locale, namespace: "documentos" }),
    getTranslations({ locale, namespace: "comun" }),
    getFormatter({ locale }),
  ]);
  const supabase = await createClient();

  const [{ data: ws }, { data: docs }] = await Promise.all([
    supabase.from("workspaces").select("id, name").eq("id", id).maybeSingle(),
    supabase
      .from("documents")
      .select("id, original_name, size_bytes, status, source_id, created_at, category")
      .eq("workspace_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (!ws) notFound();

  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "short" });
  const size = (bytes: number) =>
    bytes < 1024 * 1024
      ? tc("tamano.kb", { valor: format.number(Math.max(1, Math.round(bytes / 1024))) })
      : tc("tamano.mb", { valor: format.number(bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });

  return (
    <main lang={locale} className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Link href={`/panel/${ws.id}`} className="text-sm text-muted underline">{tc("volverA", { nombre: ws.name })}</Link>
      <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
      {!docs || docs.length === 0 ? (
        <p className="text-muted">{t("vacio")}</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-subtle">
            <tr>
              <th className="py-2">{t("columnas.recibido")}</th>
              <th>{t("columnas.archivo")}</th>
              <th>{t("columnas.tamano")}</th>
              <th>{t("columnas.origen")}</th>
              <th>{t("columnas.categoria")}</th>
              <th>{t("columnas.estado")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {docs.map((d) => (
              <tr key={d.id}>
                <td className="py-2 whitespace-nowrap">{when(d.created_at)}</td>
                <td>
                  <a href={`/api/documents/${d.id}/pdf`} target="_blank" rel="noopener noreferrer" className="underline">
                    {d.original_name}
                  </a>
                </td>
                <td>{size(d.size_bytes)}</td>
                <td>{d.source_id ? t("origen.webhook") : t("origen.manual")}</td>
                <td>{d.category ?? tc("vacio")}</td>
                <td>
                  <span className={`rounded-full px-2 py-1 text-xs ${STATUS_CLASS[d.status]}`}>{t(`estados.${d.status}`)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
