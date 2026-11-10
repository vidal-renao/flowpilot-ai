// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { effectiveInvoice, isSimulated } from "@/lib/review/corrections";
import { createClient } from "@/lib/supabase/server";
import { validationResult } from "@/lib/validation/schema";

export const metadata: Metadata = { title: "Revisión · FlowPilot AI" };

const money = new Intl.NumberFormat("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ReviewInboxPage({ params }: PageProps<"/panel/[id]/revision">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Inbox params={params} />
      </Suspense>
    </main>
  );
}

function summary(validation: unknown): { label: string; cls: string } {
  const parsed = validationResult.safeParse(validation);
  if (!parsed.success) return { label: validation == null ? "Sin validar" : "Validación ilegible", cls: "bg-zinc-100" };
  const fails = parsed.data.rules.filter((r) => r.status === "fail").length;
  const warns = parsed.data.rules.filter((r) => r.status === "warn").length;
  if (fails > 0) return { label: `${fails} ${fails === 1 ? "error" : "errores"}`, cls: "bg-red-100 text-red-800" };
  if (warns > 0) return { label: `${warns} ${warns === 1 ? "aviso" : "avisos"}`, cls: "bg-amber-100 text-amber-800" };
  return { label: "Listo para aprobar", cls: "bg-emerald-100 text-emerald-800" };
}

async function Inbox({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireUser();
  const supabase = await createClient();
  const [{ data: ws }, { data: docs, error }] = await Promise.all([
    supabase.from("workspaces").select("id, name").eq("id", id).maybeSingle(),
    supabase
      .from("documents")
      .select("id, original_name, created_at, extracted, reviewed, confidence, validation")
      .eq("workspace_id", id)
      .eq("status", "revision")
      .order("created_at", { ascending: true })
      .limit(200),
  ]);
  if (!ws) notFound();
  // Un fallo de lectura no debe parecer una bandeja vacía.
  if (error) throw new Error(`documents: ${error.code}`);

  return (
    <>
      <Link href={`/panel/${ws.id}`} className="text-sm text-zinc-600 underline">← {ws.name}</Link>
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Revisión</h1>
        <span className="text-sm text-zinc-500">{docs?.length ?? 0} pendientes</span>
      </div>
      {!docs || docs.length === 0 ? (
        <p className="text-zinc-600">No hay documentos pendientes de revisión.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-zinc-500">
            <tr>
              <th className="py-2">Proveedor</th>
              <th>Número</th>
              <th className="text-right">Total</th>
              <th className="text-right">Confianza</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {docs.map((d) => {
              const data = effectiveInvoice(d.extracted, d.reviewed);
              const state = summary(d.validation);
              const name = data?.supplier_name.value ?? d.original_name;
              return (
                <tr key={d.id}>
                  <td className="py-2">
                    <Link href={`/panel/${ws.id}/revision/${d.id}`} className="underline">
                      {name}
                    </Link>
                    {isSimulated(d.extracted) && !name.includes("simulado") ? <span className="ml-2 text-xs text-zinc-500">(simulado)</span> : null}
                  </td>
                  <td>{data?.invoice_number.value ?? "—"}</td>
                  <td className="text-right tabular-nums">
                    {data?.total_amount.value != null ? `${data.currency.value ?? ""} ${money.format(data.total_amount.value)}` : "—"}
                  </td>
                  <td className="text-right tabular-nums">{d.confidence != null ? `${Math.round(d.confidence * 100)} %` : "—"}</td>
                  <td>
                    <span className={`rounded-full px-2 py-1 text-xs ${state.cls}`}>{state.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
