// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { effectiveInvoice, isSimulated } from "@/lib/review/corrections";
import { ruleMessage } from "@/lib/review/messages";
import { REJECT_REASONS } from "@/lib/server/review";
import { createClient } from "@/lib/supabase/server";
import { validationResult } from "@/lib/validation/schema";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Revisar documento · FlowPilot AI" };

export default function ReviewDocumentPage({ params }: PageProps<"/panel/[id]/revision/[docId]">) {
  return (
    <main className="flex w-full flex-1 flex-col gap-4 p-6">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Detail params={params} />
      </Suspense>
    </main>
  );
}

async function Detail({ params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(docId).success) notFound();
  await requireUser();
  const supabase = await createClient();
  const [{ data: doc, error }, { data: role }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, workspace_id, original_name, status, extracted, reviewed, validation, review_version")
      .eq("id", docId)
      .eq("workspace_id", id)
      .maybeSingle(),
    supabase.rpc("has_role", { ws: id, roles: ["owner", "editor", "reviewer"] }),
  ]);
  if (error) throw new Error(`documents: ${error.code}`);
  if (!doc) notFound();

  const data = effectiveInvoice(doc.extracted, doc.reviewed);
  const validation = validationResult.safeParse(doc.validation);
  const rules = validation.success ? validation.data.rules.filter((r) => r.status !== "ok") : [];
  const values = Object.fromEntries(
    Object.entries(data ?? {}).map(([key, field]) => [key, field.value === null || Array.isArray(field.value) ? "" : String(field.value)]),
  );
  const doubtful = Object.entries(data ?? {})
    .filter(([, field]) => field.confidence < 0.8)
    .map(([key]) => key);

  return (
    <>
      <Link href={`/panel/${id}/revision`} className="text-sm text-zinc-600 underline">← Revisión</Link>
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold">{doc.original_name}</h1>
        <a href={`/api/documents/${doc.id}/pdf`} target="_blank" rel="noopener noreferrer" className="text-sm underline">
          Abrir PDF en otra pestaña
        </a>
      </div>
      {isSimulated(doc.extracted) ? (
        <p role="note" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          Datos simulados: no proceden de leer este PDF. Sirven para probar el flujo.
        </p>
      ) : null}
      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-2">
        <iframe
          title={`PDF ${doc.original_name}`}
          src={`/api/documents/${doc.id}/pdf?inline=1`}
          className="h-[80vh] w-full rounded-md border border-zinc-200"
        />
        <div className="flex flex-col gap-4">
          {rules.length > 0 ? (
            <ul className="flex flex-col gap-2" aria-label="Resultado de las reglas">
              {rules.map((rule) => (
                <li
                  key={rule.code}
                  className={`rounded-md p-2 text-sm ${rule.status === "fail" ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900"}`}
                >
                  <strong>{rule.status === "fail" ? "Error" : "Aviso"}:</strong> {ruleMessage(rule)}
                </li>
              ))}
            </ul>
          ) : validation.success ? (
            <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-900">Todas las reglas están bien. Listo para aprobar.</p>
          ) : null}
          {doc.status !== "revision" ? (
            <p className="text-sm text-zinc-600">Este documento ya no está en revisión.</p>
          ) : !role ? (
            <p className="text-sm text-zinc-600">Tu rol no permite revisar documentos.</p>
          ) : !data ? (
            <p className="text-sm text-zinc-600">No hay datos extraídos que revisar.</p>
          ) : (
            <ReviewForm
              workspaceId={id}
              documentId={doc.id}
              version={doc.review_version}
              values={values}
              doubtful={doubtful}
              fails={rules.filter((r) => r.status === "fail").map((r) => ({ code: r.code, message: ruleMessage(r) }))}
              rejectReasons={Object.entries(REJECT_REASONS).map(([value, label]) => ({ value, label }))}
            />
          )}
        </div>
      </div>
    </>
  );
}
