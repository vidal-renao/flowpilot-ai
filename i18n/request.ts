// © 2026 VIDAL ECOSYSTEM
// Configuración por petición de next-intl. No hay segmento `[locale]` en la URL:
// el idioma lo decide quien llama (`getTranslations({ locale })`) o la cabecera del navegador.
import { getRequestConfig } from "next-intl/server";
import { isLocale, TIME_ZONE } from "./locales";
import { loadMessages } from "./messages";
import { browserLocale } from "./server";

export default getRequestConfig(async ({ locale }) => {
  const resolved = isLocale(locale) ? locale : await browserLocale();
  return {
    locale: resolved,
    messages: await loadMessages(resolved),
    // Siempre Suiza, sea cual sea el idioma.
    timeZone: TIME_ZONE,
  };
});
