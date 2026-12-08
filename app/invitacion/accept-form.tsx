// © 2026 VIDAL ECOSYSTEM
"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { acceptInvitation, type AcceptState } from "./actions";

const initial: AcceptState = {};

export function AcceptForm({ token }: { token: string }) {
  const t = useTranslations("invitacion");
  const [state, action, pending] = useActionState(acceptInvitation, initial);
  return (
    <form action={action} className="flex flex-col items-center gap-3">
      <input type="hidden" name="token" value={token} />
      <button type="submit" disabled={pending} className="rounded-md bg-primary px-4 py-2 text-primary-fg disabled:opacity-60">
        {pending ? t("aceptando") : t("aceptar")}
      </button>
      {state.error ? <p role="alert" className="text-sm text-danger-fg">{state.error}</p> : null}
    </form>
  );
}
