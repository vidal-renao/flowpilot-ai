// © 2026 VIDAL ECOSYSTEM
// Tipos de next-intl: el alemán es el catálogo de referencia, así que `t()` solo acepta
// claves que existan en `messages/de.json`. Una clave mal escrita no compila.
import type { AppLocale } from "./i18n/locales";
import de from "./messages/de.json";

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: typeof de;
  }
}
