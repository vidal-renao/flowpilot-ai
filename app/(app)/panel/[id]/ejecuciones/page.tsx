// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { ExecutionStatus } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Ejecuciones · FlowPilot AI" };

const STATUS: Record<ExecutionStatus, { label: string; cls: string }> = {
  en_cola: { label: "En cola", cls: "bg-zinc-100" },
  en_curso: { label: "En curso", cls: "bg-sky-100" },
  completado: { label: "Completado", cls: "bg-emerald-100" },
  fallido: { label: "Fallido", cls: "bg-red-100" },
};

const ERRORS: Record<string, string> = {
  extract_failed: "Falló la extracción",
  validate_failed: "Falló la validación",
  report_failed: "n8n no pudo informar",
  lock_timeout: "Se agotó el tiempo",
};

const when = new Intl.DateTimeFormat("es-CH", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zurich" });

function duration(start: string | null, end: string | null): string {
  if (!start || !end) return "—";
  const s = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export default function ExecutionsPage({ params }: PageProps<"/panel/[id]/ejecuciones">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Executions params={params} />
      </Suspense>
    </main>
  );
}

async function Executions({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireUser();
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

  return (
    <>
      <Link href={`/panel/${ws.id}`} className="text-sm text-zinc-600 underline">← {ws.name}</Link>
      <h1 className="text-2xl font-semibold">Ejecuciones</h1>
      {!executions || executions.length === 0 ? (
        <p className="text-zinc-600">Todavía no hay ejecuciones.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-zinc-500">
            <tr>
              <th className="py-2">Documento</th>
              <th>Creada</th>
              <th>Estado</th>
              <th className="text-right">Intentos</th>
              <th className="text-right">Duración</th>
              <th>Pasos</th>
              <th>Error</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 align-top">
            {executions.map((e) => (
              <tr key={e.id}>
                <td className="py-2">{names.get(e.document_id) ?? e.document_id.slice(0, 8)}</td>
                <td>{when.format(new Date(e.created_at))}</td>
                <td>
                  <span className={`rounded-full px-2 py-1 text-xs ${STATUS[e.status].cls}`}>{STATUS[e.status].label}</span>
                </td>
                <td className="text-right tabular-nums">{e.attempt}</td>
                <td className="text-right tabular-nums">{duration(e.started_at, e.finished_at)}</td>
                <td>
                  <ul className="text-xs text-zinc-600">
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
                <td className="text-xs">{e.last_error ? (ERRORS[e.last_error] ?? e.last_error) : "—"}</td>
                <td>{e.status === "fallido" && owner ? <RetryButton workspaceId={ws.id} executionId={e.id} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
