// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/supabase/database.types";
import { signOut } from "../../login/actions";
import { CreateWorkspaceForm } from "./create-workspace-form";
import { AcceptPendingButton } from "./pending-invitation";

export const metadata: Metadata = { title: "Panel · FlowPilot AI" };

const ROLE_LABEL: Record<MemberRole, string> = { owner: "Propietario", editor: "Editor", reviewer: "Revisor" };

export default function PanelPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Espacios de trabajo</h1>
        <form action={signOut}>
          <button type="submit" className="text-sm text-zinc-600 underline">Salir</button>
        </form>
      </header>
      <Suspense fallback={null}>
        <PendingInvitations />
      </Suspense>
      <CreateWorkspaceForm />
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <WorkspaceList />
      </Suspense>
    </main>
  );
}

async function WorkspaceList() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .select("id, name, locale, created_at, memberships(user_id, role)")
    .order("created_at", { ascending: false });

  if (error) return <p role="alert" className="text-red-700">No se pudieron cargar los espacios.</p>;

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-zinc-500">Sesión: {user.email ?? user.id}</p>
      {data.length === 0 ? (
        <p className="text-zinc-600">Todavía no tienes espacios. Crea el primero arriba.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
          {data.map((ws) => {
            const mine = ws.memberships.find((m) => m.user_id === user.id);
            return (
              <li key={ws.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <Link href={`/panel/${ws.id}`} className="font-medium underline-offset-2 hover:underline">{ws.name}</Link>
                  <p className="text-sm text-zinc-500">
                    {ws.locale.toUpperCase()} · {ws.memberships.length} miembro{ws.memberships.length === 1 ? "" : "s"}
                  </p>
                </div>
                <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs">{mine ? ROLE_LABEL[mine.role] : "—"}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

async function PendingInvitations() {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_pending_invitations");
  if (!data || data.length === 0) return null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-emerald-300 bg-emerald-50 p-4">
      <h2 className="font-medium">Invitaciones pendientes</h2>
      <ul className="flex flex-col gap-2">
        {data.map((inv) => (
          <li key={inv.id} className="flex items-center justify-between gap-4 text-sm">
            <span>
              <strong>{inv.workspace_name}</strong> te invita como {ROLE_LABEL[inv.role]}
            </span>
            <AcceptPendingButton invitationId={inv.id} />
          </li>
        ))}
      </ul>
    </section>
  );
}
