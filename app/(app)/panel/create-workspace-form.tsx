// © 2026 VIDAL ECOSYSTEM
"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { createWorkspace, type CreateWorkspaceState } from "./actions";

const initial: CreateWorkspaceState = {};

export function CreateWorkspaceForm() {
  const t = useTranslations("panel.crear");
  const tc = useTranslations("comun");
  const [state, action, pending] = useActionState(createWorkspace, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t("nombre")}
        <input
          name="name"
          required
          maxLength={120}
          placeholder={t("nombreEjemplo")}
          className="w-64 rounded-md border border-line-strong px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("idioma")}
        <select name="locale" defaultValue="de" className="rounded-md border border-line-strong px-3 py-2">
          {/* Los nombres de los idiomas van en su propio idioma, igual en las tres versiones. */}
          <option value="de">{tc("idiomas.de")}</option>
          <option value="en">{tc("idiomas.en")}</option>
          <option value="es">{tc("idiomas.es")}</option>
        </select>
      </label>
      <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-2 text-primary-fg disabled:opacity-60">
        {pending ? t("creando") : t("crear")}
      </button>
      {state.error ? <p role="alert" className="w-full text-sm text-danger-fg">{state.error}</p> : null}
      {state.ok ? <p role="status" className="w-full text-sm text-success-fg">{t("creado")}</p> : null}
    </form>
  );
}
