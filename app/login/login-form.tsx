// © 2026 VIDAL ECOSYSTEM
"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "./actions";

const initial: AuthState = {};

export function LoginForm() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [state, action, pending] = useActionState(mode === "signin" ? signIn : signUp, initial);
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const linkFailed = params.get("error") === "enlace";

  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1 text-sm">
        Email
        <input name="email" type="email" autoComplete="email" required className="rounded-md border border-zinc-300 px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Contraseña
        <input
          name="password"
          type="password"
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          minLength={8}
          required
          className="rounded-md border border-zinc-300 px-3 py-2"
        />
      </label>

      {linkFailed && !state.error ? (
        <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          El enlace del email no es válido: ya se usó, caducó o se abrió en otro navegador.
        </p>
      ) : null}
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      {state.info ? <p role="status" className="text-sm text-emerald-700">{state.info}</p> : null}

      <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
        {pending ? "Un momento…" : mode === "signin" ? "Entrar" : "Crear cuenta"}
      </button>
      <button
        type="button"
        onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        className="text-sm text-zinc-600 underline"
      >
        {mode === "signin" ? "¿No tienes cuenta? Crear una" : "Ya tengo cuenta"}
      </button>
      {mode === "signin" ? (
        <Link href="/recuperar" className="text-center text-sm text-zinc-600 underline">¿Has olvidado tu contraseña?</Link>
      ) : null}
    </form>
  );
}
