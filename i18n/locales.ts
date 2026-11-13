// © 2026 VIDAL ECOSYSTEM
// Idiomas de la interfaz (B7). Sin lógica de servidor: esto se puede importar desde cualquier sitio.
import type { Locale } from "@/lib/supabase/database.types";

/** Los tres idiomas de la aplicación. Coinciden con la columna `workspaces.locale`. */
export const LOCALES = ["de", "en", "es"] as const satisfies readonly Locale[];

export type AppLocale = (typeof LOCALES)[number];

/** El cliente es una PYME suiza: el alemán manda. */
export const DEFAULT_LOCALE: AppLocale = "de";

/** Cookie con el idioma que el usuario eligió él mismo: manda sobre el del espacio y sobre el navegador. */
export const LOCALE_COOKIE = "fp_locale";

/** Cada idioma en su propio idioma (no se traduce). La ñ va escapada: el test de i18n veta el español incrustado. */
export const LOCALE_NAMES = { de: "Deutsch", en: "English", es: "Espa\u00f1ol" } as const satisfies Record<AppLocale, string>;

/** La zona horaria no depende del idioma: siempre Suiza. */
export const TIME_ZONE = "Europe/Zurich";

export function isLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

type Ranked = { tag: string; quality: number; order: number };

/**
 * Elige idioma a partir de la cabecera `Accept-Language` del navegador.
 * Se usa solo en las pantallas sin espacio de trabajo; `de` es el último recurso.
 */
export function pickLocale(acceptLanguage: string | null | undefined): AppLocale {
  if (!acceptLanguage) return DEFAULT_LOCALE;

  const ranked: Ranked[] = [];
  for (const [order, part] of acceptLanguage.split(",").entries()) {
    const [rawTag = "", ...params] = part.trim().split(";");
    const tag = rawTag.trim().toLowerCase();
    if (tag === "") continue;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="))?.slice(2);
    const quality = q === undefined ? 1 : Number.parseFloat(q);
    if (!Number.isFinite(quality) || quality <= 0) continue;
    ranked.push({ tag, quality, order });
  }

  ranked.sort((a, b) => b.quality - a.quality || a.order - b.order);

  for (const { tag } of ranked) {
    if (tag === "*") return DEFAULT_LOCALE;
    const primary = tag.split("-")[0];
    if (isLocale(primary)) return primary;
  }
  return DEFAULT_LOCALE;
}
