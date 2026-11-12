// © 2026 VIDAL ECOSYSTEM
// De dónde sale el idioma en el servidor (B7):
//   - pantallas de un espacio de trabajo → `workspaces.locale`;
//   - pantallas sin espacio (`/`, `/login`, `/recuperar`, `/panel`, …) → `Accept-Language`;
//   - si nada sirve → `de`.
import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_LOCALE, isLocale, pickLocale, type AppLocale } from "./locales";

export const browserLocale = cache(async function browserLocale(): Promise<AppLocale> {
  return pickLocale((await headers()).get("accept-language"));
});

/**
 * Idioma del espacio de trabajo. Lectura con la sesión del usuario: si no es miembro,
 * RLS no devuelve nada y se cae al idioma por defecto. `cache` evita repetir la consulta
 * entre `generateMetadata` y la propia pantalla.
 */
export const workspaceLocale = cache(async function workspaceLocale(workspaceId: string): Promise<AppLocale> {
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("locale").eq("id", workspaceId).maybeSingle();
  const locale = data?.locale;
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});
