// © 2026 VIDAL ECOSYSTEM
"use client";

import { useActionState } from "react";
import { acceptPendingInvitation, type AcceptPendingState } from "./actions";

const initial: AcceptPendingState = {};

export function AcceptPendingButton({ invitationId }: { invitationId: string }) {
  const [state, action, pending] = useActionState(acceptPendingInvitation, initial);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="invitationId" value={invitationId} />
      <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-1 text-sm text-white disabled:opacity-60">
        {pending ? "Aceptando…" : "Aceptar"}
      </button>
      {state.error ? <p role="alert" className="text-xs text-red-700">{state.error}</p> : null}
    </form>
  );
}
