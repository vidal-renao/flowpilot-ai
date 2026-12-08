// © 2026 VIDAL ECOSYSTEM
"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "./actions";

const initial: AuthState = {};

export function LoginForm() {
  const t = useTranslations("login");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [state, action, pending] = useActionState(mode === "signin" ? signIn : signUp, initial);
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const linkFailed = params.get("error") === "enlace";

  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1 text-sm">
        {t("email")}
        <input name="email" type="email" autoComplete="email" required className="rounded-md border border-line-strong px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("contrasena")}
        <input
          name="password"
          type="password"
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          minLength={8}
          required
          className="rounded-md border border-line-strong px-3 py-2"
        />
      </label>

      {linkFailed && !state.error ? (
        <p role="alert" className="rounded-md bg-warn-bg p-3 text-sm text-warn-fg">
          {t("enlaceInvalido")}
        </p>
      ) : null}
      {state.error ? <p role="alert" className="text-sm text-danger-fg">{state.error}</p> : null}
      {state.info ? <p role="status" className="text-sm text-success-fg">{state.info}</p> : null}

      <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-2 text-primary-fg disabled:opacity-60">
        {pending ? t("esperando") : mode === "signin" ? t("entrar") : t("crearCuenta")}
      </button>
      <button
        type="button"
        onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        className="text-sm text-muted underline"
      >
        {mode === "signin" ? t("irACrear") : t("irAEntrar")}
      </button>
      {mode === "signin" ? (
        <Link href="/recuperar" className="text-center text-sm text-muted underline">{t("olvidada")}</Link>
      ) : null}
    </form>
  );
}
