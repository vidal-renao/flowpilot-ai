// © 2026 VIDAL ECOSYSTEM
// De dónde sale el idioma en el servidor (B7):
//   - si el usuario eligió idioma con el selector (cookie `fp_locale`) → ese, en todas las pantallas;
//   - pantallas de un espacio de trabajo → `workspaces.locale`;
//   - pantallas sin espacio (`/`, `/login`, `/recuperar`, `/panel`, …) → `Accept-Language`;
//   - si nada sirve → `de`.
import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, pickLocale, type AppLocale } from "./locales";

/** Idioma elegido por el usuario con el selector, si lo hay. */
export const userLocale = cache(async function userLocale(): Promise<AppLocale | null> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : null;
});

export const browserLocale = cache(async function browserLocale(): Promise<AppLocale> {
  return (await userLocale()) ?? pickLocale((await headers()).get("accept-language"));
});

/**
 * Idioma del espacio de trabajo. Lectura con la sesión del usuario: si no es miembro,
 * RLS no devuelve nada y se cae al idioma por defecto. `cache` evita repetir la consulta
 * entre `generateMetadata` y la propia pantalla.
 */
export const workspaceLocale = cache(async function workspaceLocale(workspaceId: string): Promise<AppLocale> {
  const chosen = await userLocale();
  if (chosen) return chosen;
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("locale").eq("id", workspaceId).maybeSingle();
  const locale = data?.locale;
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});
