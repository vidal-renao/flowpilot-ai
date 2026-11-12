// © 2026 VIDAL ECOSYSTEM
"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { createInvitation, type InviteState } from "./actions";

const initial: InviteState = {};

function LinkBox({ link }: { link: string }) {
  const t = useTranslations("espacio.invitar");
  const tc = useTranslations("comun");
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm">
      <p>{t("aviso")}</p>
      <code className="break-all rounded bg-white p-2">{link}</code>
      <button
        type="button"
        className="self-start rounded-md border border-zinc-300 bg-white px-3 py-1"
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
        }}
      >
        {copied ? tc("copiado") : t("copiar")}
      </button>
    </div>
  );
}

export function InviteForm({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations("espacio.invitar");
  const tc = useTranslations("comun");
  const [state, action, pending] = useActionState(createInvitation, initial);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <label className="flex flex-col gap-1 text-sm">
          {t("email")}
          <input name="email" type="email" required className="w-64 rounded-md border border-zinc-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("rol")}
          <select name="role" defaultValue="reviewer" className="rounded-md border border-zinc-300 px-3 py-2">
            <option value="reviewer">{tc("roles.reviewer")}</option>
            <option value="editor">{tc("roles.editor")}</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
          {pending ? t("creando") : t("crear")}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      {state.link ? <LinkBox link={state.link} /> : null}
    </div>
  );
}

/** Genera un enlace nuevo para una invitación pendiente (mismo email y rol); el anterior deja de valer. */
export function RenewInvitation({ workspaceId, email, role }: { workspaceId: string; email: string; role: "editor" | "reviewer" }) {
  const t = useTranslations("espacio.invitar");
  const [state, action, pending] = useActionState(createInvitation, initial);
  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="role" value={role} />
        <button type="submit" disabled={pending} className="underline disabled:opacity-60">
          {pending ? t("generando") : t("nuevoEnlace")}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-red-700">{state.error}</p> : null}
      {state.link ? <LinkBox link={state.link} /> : null}
    </div>
  );
}
