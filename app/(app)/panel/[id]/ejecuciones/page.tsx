// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { AppIntlProvider } from "@/i18n/provider";
import { workspaceLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import type { ExecutionStatus } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { RetryButton } from "./retry-button";

export async function generateMetadata({ params }: PageProps<"/panel/[id]/ejecuciones">): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations({ locale: await workspaceLocale(id), namespace: "ejecuciones" });
  return { title: t("titulo") };
}

const STATUS_CLASS: Record<ExecutionStatus, string> = {
  en_cola: "bg-surface-muted",
  en_curso: "bg-info-strong",
  completado: "bg-success-strong",
  fallido: "bg-danger-strong",
};

/** Códigos de error con texto propio; cualquier otro se muestra tal cual. */
const ERROR_CODES = ["extract_failed", "validate_failed", "report_failed", "lock_timeout"] as const;
type ErrorCode = (typeof ERROR_CODES)[number];

function isErrorCode(value: string): value is ErrorCode {
  return (ERROR_CODES as readonly string[]).includes(value);
}

export default function ExecutionsPage({ params }: PageProps<"/panel/[id]/ejecuciones">) {
  return (
    <Suspense fallback={<main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-8" aria-busy="true" />}>
      <Executions params={params} />
    </Suspense>
  );
}

async function Executions({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireUser();
  const locale = await workspaceLocale(id);
  const [t, tc, format] = await Promise.all([
    getTranslations({ locale, namespace: "ejecuciones" }),
    getTranslations({ locale, namespace: "comun" }),
    getFormatter({ locale }),
  ]);
  const supabase = await createClient();
  const [{ data: ws }, { data: executions, error }, { data: owner }] = await Promise.all([
    supabase.from("workspaces").select("id, name").eq("id", id).maybeSingle(),
    supabase
      .from("executions")
      .select("id, document_id, status, attempt, last_error, started_at, finished_at, created_at")
      .eq("workspace_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("has_role", { ws: id, roles: ["owner"] }),
  ]);
  if (!ws) notFound();
  if (error) throw new Error(`executions: ${error.code}`);

  const ids = executions?.map((e) => e.id) ?? [];
  const [{ data: steps }, { data: docs }] = ids.length
    ? await Promise.all([
        supabase
          .from("execution_steps")
          .select("execution_id, attempt, step, status, duration_ms, error_code")
          .in("execution_id", ids)
          .order("id", { ascending: true }),
        supabase.from("documents").select("id, original_name").in("id", [...new Set(executions?.map((e) => e.document_id))]),
      ])
    : [{ data: [] }, { data: [] }];
  const names = new Map(docs?.map((d) => [d.id, d.original_name]));

  const duration = (start: string | null, end: string | null): string => {
    if (!start || !end) return tc("vacio");
    const s = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
    return s < 60
      ? tc("duracion.segundos", { segundos: s })
      : tc("duracion.minutos", { minutos: Math.floor(s / 60), segundos: s % 60 });
  };

  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-8">
        <Link href={`/panel/${ws.id}`} className="text-sm text-muted underline">{tc("volverA", { nombre: ws.name })}</Link>
        <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
        {!executions || executions.length === 0 ? (
          <p className="text-muted">{t("vacio")}</p>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_td:first-child]:pl-0 [&_th]:px-3 [&_th:first-child]:pl-0">
            <thead className="border-b border-line text-subtle">
              <tr>
                <th className="py-2">{t("columnas.documento")}</th>
                <th>{t("columnas.creada")}</th>
                <th>{t("columnas.estado")}</th>
                <th className="text-right">{t("columnas.intentos")}</th>
                <th className="text-right">{t("columnas.duracion")}</th>
                <th>{t("columnas.pasos")}</th>
                <th>{t("columnas.error")}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {executions.map((e) => (
                <tr key={e.id}>
                  <td className="py-2">{names.get(e.document_id) ?? e.document_id.slice(0, 8)}</td>
                  <td>{format.dateTime(new Date(e.created_at), { dateStyle: "short", timeStyle: "short" })}</td>
                  <td>
                    <span className={`rounded-full px-2 py-1 text-xs ${STATUS_CLASS[e.status]}`}>{t(`estados.${e.status}`)}</span>
                  </td>
                  <td className="text-right tabular-nums">{format.number(e.attempt)}</td>
                  <td className="text-right tabular-nums">{duration(e.started_at, e.finished_at)}</td>
                  <td>
                    <ul className="text-xs text-muted">
                      {steps
                        ?.filter((s) => s.execution_id === e.id)
                        .map((s) => (
                          <li key={`${s.attempt}-${s.step}`}>
                            #{s.attempt} {s.step} · {s.status === "ok" ? "ok" : (s.error_code ?? "error")}
                            {s.duration_ms != null ? ` · ${s.duration_ms} ms` : ""}
                          </li>
                        ))}
                    </ul>
                  </td>
                  <td className="text-xs">
                    {e.last_error ? (isErrorCode(e.last_error) ? t(`errores.${e.last_error}`) : e.last_error) : tc("vacio")}
                  </td>
                  <td>{e.status === "fallido" && owner ? <RetryButton workspaceId={ws.id} executionId={e.id} /> : null}</td>
                </tr>
              ))}
            </tbody>
            </table>
            </div>
          )}
      </main>
    </AppIntlProvider>
  );
}
