// © 2026 VIDAL ECOSYSTEM
"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { requestPasswordReset, type ResetState } from "./actions";

const initial: ResetState = {};

export function ResetForm() {
  const t = useTranslations("recuperar");
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  const linkFailed = useSearchParams().get("error") === "enlace";
  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-4">
      {linkFailed && !state.info ? (
        <p role="alert" className="rounded-md bg-warn-bg p-3 text-sm text-warn-fg">
          {t("enlaceInvalido")}
        </p>
      ) : null}
      <label className="flex flex-col gap-1 text-sm">
        {t("email")}
        <input name="email" type="email" autoComplete="email" required className="rounded-md border border-line-strong px-3 py-2" />
      </label>
      {state.error ? <p role="alert" className="text-sm text-danger-fg">{state.error}</p> : null}
      {state.info ? <p role="status" className="text-sm text-success-fg">{state.info}</p> : null}
      <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-2 text-primary-fg disabled:opacity-60">
        {pending ? t("enviando") : t("enviar")}
      </button>
    </form>
  );
}
