// © 2026 VIDAL ECOSYSTEM
"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { requestPasswordReset, type ResetState } from "./actions";

const initial: ResetState = {};

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  const linkFailed = useSearchParams().get("error") === "enlace";
  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-4">
      {linkFailed && !state.info ? (
        <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          El enlace ya se había usado, ha caducado o se abrió en otro navegador. Pide uno nuevo aquí y ábrelo en este
          mismo navegador.
        </p>
      ) : null}
      <label className="flex flex-col gap-1 text-sm">
        Email de tu cuenta
        <input name="email" type="email" autoComplete="email" required className="rounded-md border border-zinc-300 px-3 py-2" />
      </label>
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      {state.info ? <p role="status" className="text-sm text-emerald-700">{state.info}</p> : null}
      <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
        {pending ? "Enviando…" : "Enviar enlace"}
      </button>
    </form>
  );
}
