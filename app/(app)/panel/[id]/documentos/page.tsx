// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { DocumentStatus } from "@/lib/supabase/database.types";

export const metadata: Metadata = { title: "Documentos · FlowPilot AI" };

const STATUS: Record<DocumentStatus, { label: string; cls: string }> = {
  recibido: { label: "Recibido", cls: "bg-zinc-100" },
  extrayendo: { label: "Extrayendo", cls: "bg-sky-100" },
  revision: { label: "En revisión", cls: "bg-amber-100" },
  aprobado: { label: "Aprobado", cls: "bg-emerald-100" },
  rechazado: { label: "Rechazado", cls: "bg-red-100" },
  fallido: { label: "Fallido", cls: "bg-red-100" },
};

const dateTime = new Intl.DateTimeFormat("es-CH", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zurich" });

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function DocumentsPage({ params }: PageProps<"/panel/[id]/documentos">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <DocumentList params={params} />
      </Suspense>
    </main>
  );
}

async function DocumentList({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireUser();
  const supabase = await createClient();

  const [{ data: ws }, { data: docs }] = await Promise.all([
    supabase.from("workspaces").select("id, name").eq("id", id).maybeSingle(),
    supabase
      .from("documents")
      .select("id, original_name, size_bytes, status, source_id, created_at")
      .eq("workspace_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (!ws) notFound();

  return (
    <>
      <Link href={`/panel/${ws.id}`} className="text-sm text-zinc-600 underline">← {ws.name}</Link>
      <h1 className="text-2xl font-semibold">Documentos</h1>
      {!docs || docs.length === 0 ? (
        <p className="text-zinc-600">Todavía no hay documentos. Sube un PDF o envíalo por un webhook.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-zinc-500">
            <tr>
              <th className="py-2">Recibido</th>
              <th>Archivo</th>
              <th>Tamaño</th>
              <th>Origen</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {docs.map((d) => (
              <tr key={d.id}>
                <td className="py-2 whitespace-nowrap">{dateTime.format(new Date(d.created_at))}</td>
                <td>
                  <a href={`/api/documents/${d.id}/pdf`} target="_blank" rel="noopener noreferrer" className="underline">
                    {d.original_name}
                  </a>
                </td>
                <td>{size(d.size_bytes)}</td>
                <td>{d.source_id ? "Webhook" : "Subida manual"}</td>
                <td>
                  <span className={`rounded-full px-2 py-1 text-xs ${STATUS[d.status].cls}`}>{STATUS[d.status].label}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
