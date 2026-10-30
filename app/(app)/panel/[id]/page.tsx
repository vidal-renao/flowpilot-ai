// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/supabase/database.types";
import { revokeInvitation, setAiConsent } from "./actions";
import { InviteForm, RenewInvitation } from "./invite-form";

export const metadata: Metadata = { title: "Espacio · FlowPilot AI" };

const ROLE_LABEL: Record<MemberRole, string> = { owner: "Propietario", editor: "Editor", reviewer: "Revisor" };

const ACTION_LABEL: Record<string, string> = {
  "workspace.created": "Espacio creado",
  "workspace.updated": "Espacio modificado",
  "workspace.retention_changed": "Retención modificada",
  "ai_consent.granted": "Consentimiento de IA aceptado",
  "ai_consent.revoked": "Consentimiento de IA retirado",
  "member.added": "Miembro añadido",
  "member.role_changed": "Rol cambiado",
  "member.removed": "Miembro eliminado",
  "invitation.created": "Invitación creada",
  "invitation.accepted": "Invitación aceptada",
  "invitation.revoked": "Invitación retirada",
};

const dateTime = new Intl.DateTimeFormat("es-CH", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zurich" });

export default function WorkspacePage({ params }: PageProps<"/panel/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-8">
      <Link href="/panel" className="text-sm text-zinc-600 underline">← Espacios</Link>
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <WorkspaceDetail params={params} />
      </Suspense>
    </main>
  );
}

async function WorkspaceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const user = await requireUser();
  const supabase = await createClient();
  const { data: ws } = await supabase
    .from("workspaces")
    .select("id, name, locale, retention_days, ai_external_consent_at, memberships(user_id, role, created_at)")
    .eq("id", id)
    .maybeSingle();
  if (!ws) notFound(); // no existe o no eres miembro (RLS)

  const myRole = ws.memberships.find((m) => m.user_id === user.id)?.role;
  const isOwner = myRole === "owner";

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-2xl font-semibold">{ws.name}</h1>
        <p className="text-sm text-zinc-500">
          {ws.locale.toUpperCase()} · retención {ws.retention_days} días · tu rol: {myRole ? ROLE_LABEL[myRole] : "—"}
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Miembros</h2>
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
          {ws.memberships.map((m) => (
            <li key={m.user_id} className="flex items-center justify-between px-4 py-2 text-sm">
              <span>{m.user_id === user.id ? `Tú (${user.email ?? "sin email"})` : `Miembro ${m.user_id.slice(0, 8)}`}</span>
              <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs">{ROLE_LABEL[m.role]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Extracción con IA</h2>
        <p className="text-sm text-zinc-600">
          FlowPilot usa OpenAI y Anthropic (EE. UU.) para leer los documentos. Solo se envía el documento a extraer, nunca
          historiales ni datos de otros espacios. Sin tu consentimiento la extracción está desactivada (nDSG).
        </p>
        {ws.ai_external_consent_at ? (
          <p className="text-sm text-emerald-700">Aceptado el {dateTime.format(new Date(ws.ai_external_consent_at))}.</p>
        ) : (
          <p className="text-sm text-amber-700">Desactivada: falta el consentimiento del propietario.</p>
        )}
        {isOwner ? (
          <form action={setAiConsent}>
            <input type="hidden" name="workspaceId" value={ws.id} />
            <input type="hidden" name="accept" value={ws.ai_external_consent_at ? "no" : "yes"} />
            <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 text-sm">
              {ws.ai_external_consent_at ? "Retirar consentimiento" : "Acepto el uso de proveedores de IA fuera de Suiza"}
            </button>
          </form>
        ) : null}
      </section>

      {isOwner ? (
        <Suspense fallback={null}>
          <OwnerSections workspaceId={ws.id} />
        </Suspense>
      ) : null}
    </div>
  );
}

async function OwnerSections({ workspaceId }: { workspaceId: string }) {
  const supabase = await createClient();
  const [{ data: invitations }, { data: events }] = await Promise.all([
    supabase
      .from("invitations")
      .select("id, email, role, expires_at")
      .eq("workspace_id", workspaceId)
      .is("accepted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("audit_log")
      .select("id, action, actor_id, details, created_at")
      .eq("workspace_id", workspaceId)
      .order("id", { ascending: false })
      .limit(20),
  ]);

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Invitar</h2>
        <InviteForm workspaceId={workspaceId} />
        {invitations && invitations.length > 0 ? (
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-col gap-2 px-4 py-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <span>
                    {inv.email} · {ROLE_LABEL[inv.role]} · caduca {dateTime.format(new Date(inv.expires_at))}
                  </span>
                  <div className="flex items-start gap-4">
                    <RenewInvitation workspaceId={workspaceId} email={inv.email} role={inv.role} />
                    <form action={revokeInvitation}>
                      <input type="hidden" name="workspaceId" value={workspaceId} />
                      <input type="hidden" name="invitationId" value={inv.id} />
                      <button type="submit" className="text-red-700 underline">Retirar</button>
                    </form>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Registro de actividad</h2>
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 text-sm">
          {(events ?? []).map((e) => (
            <li key={e.id} className="flex justify-between px-4 py-2">
              <span>{ACTION_LABEL[e.action] ?? e.action}</span>
              <span className="text-zinc-500">{dateTime.format(new Date(e.created_at))}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
