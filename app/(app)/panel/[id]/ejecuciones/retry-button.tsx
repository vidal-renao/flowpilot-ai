// © 2026 VIDAL ECOSYSTEM
"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { retryAction, type RetryState } from "./actions";

const empty: RetryState = {};

export function RetryButton({ workspaceId, executionId }: { workspaceId: string; executionId: string }) {
  const t = useTranslations("ejecuciones.reintentar");
  const [state, action, pending] = useActionState(retryAction, empty);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="executionId" value={executionId} />
      <button type="submit" disabled={pending || state.ok} className="rounded-md border border-line-strong px-2 py-1 text-xs">
        {state.ok ? t("enCola") : t("boton")}
      </button>
      {state.error ? <span role="alert" className="text-xs text-danger-fg">{state.error}</span> : null}
    </form>
  );
}
