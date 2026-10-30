// © 2026 VIDAL ECOSYSTEM
"use client";

import { useActionState, useState } from "react";
import { createInvitation, type InviteState } from "./actions";

const initial: InviteState = {};

function LinkBox({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm">
      <p>
        Enlace de un solo uso, válido 7 días. Envíalo tú a la persona; solo funciona con su email. Por seguridad no se
        guarda: si lo pierdes, pulsa «Nuevo enlace» en la invitación.
      </p>
      <code className="break-all rounded bg-white p-2">{link}</code>
      <button
        type="button"
        className="self-start rounded-md border border-zinc-300 bg-white px-3 py-1"
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
        }}
      >
        {copied ? "Copiado" : "Copiar enlace"}
      </button>
    </div>
  );
}

export function InviteForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(createInvitation, initial);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <label className="flex flex-col gap-1 text-sm">
          Email de la persona
          <input name="email" type="email" required className="w-64 rounded-md border border-zinc-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Rol
          <select name="role" defaultValue="reviewer" className="rounded-md border border-zinc-300 px-3 py-2">
            <option value="reviewer">Revisor</option>
            <option value="editor">Editor</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
          {pending ? "Creando…" : "Crear enlace de invitación"}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      {state.link ? <LinkBox link={state.link} /> : null}
    </div>
  );
}

/** Genera un enlace nuevo para una invitación pendiente (mismo email y rol); el anterior deja de valer. */
export function RenewInvitation({ workspaceId, email, role }: { workspaceId: string; email: string; role: "editor" | "reviewer" }) {
  const [state, action, pending] = useActionState(createInvitation, initial);
  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="role" value={role} />
        <button type="submit" disabled={pending} className="underline disabled:opacity-60">
          {pending ? "Generando…" : "Nuevo enlace"}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-red-700">{state.error}</p> : null}
      {state.link ? <LinkBox link={state.link} /> : null}
    </div>
  );
}
