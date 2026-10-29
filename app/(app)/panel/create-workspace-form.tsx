// © 2026 VIDAL ECOSYSTEM
"use client";

import { useActionState } from "react";
import { createWorkspace, type CreateWorkspaceState } from "./actions";

const initial: CreateWorkspaceState = {};

export function CreateWorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspace, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Nombre del espacio
        <input name="name" required maxLength={120} placeholder="Treuhand Muster AG" className="w-64 rounded-md border border-zinc-300 px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Idioma
        <select name="locale" defaultValue="de" className="rounded-md border border-zinc-300 px-3 py-2">
          <option value="de">Deutsch</option>
          <option value="en">English</option>
          <option value="es">Español</option>
        </select>
      </label>
      <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
        {pending ? "Creando…" : "Crear espacio"}
      </button>
      {state.error ? <p role="alert" className="w-full text-sm text-red-700">{state.error}</p> : null}
      {state.ok ? <p role="status" className="w-full text-sm text-emerald-700">Espacio creado.</p> : null}
    </form>
  );
}
