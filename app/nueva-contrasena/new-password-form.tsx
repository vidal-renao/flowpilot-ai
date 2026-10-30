// © 2026 VIDAL ECOSYSTEM
"use client";

import { useActionState } from "react";
import { updatePassword, type NewPasswordState } from "./actions";

const initial: NewPasswordState = {};

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, initial);
  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Contraseña nueva
        <input name="password" type="password" autoComplete="new-password" minLength={8} required className="rounded-md border border-zinc-300 px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Repítela
        <input name="confirm" type="password" autoComplete="new-password" minLength={8} required className="rounded-md border border-zinc-300 px-3 py-2" />
      </label>
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
        {pending ? "Guardando…" : "Guardar contraseña"}
      </button>
    </form>
  );
}
