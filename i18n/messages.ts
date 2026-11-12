// © 2026 VIDAL ECOSYSTEM
// Carga del catálogo de mensajes. Un archivo por idioma en `messages/`.
import type { AppLocale } from "./locales";

const CATALOGS = {
  de: () => import("@/messages/de.json").then((module) => module.default),
  en: () => import("@/messages/en.json").then((module) => module.default),
  es: () => import("@/messages/es.json").then((module) => module.default),
} as const;

export type Catalog = Awaited<ReturnType<(typeof CATALOGS)["de"]>>;

export function loadMessages(locale: AppLocale): Promise<Catalog> {
  return CATALOGS[locale]();
}
