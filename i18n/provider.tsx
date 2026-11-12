// © 2026 VIDAL ECOSYSTEM
// Pone el idioma y los mensajes al alcance de los componentes de cliente del subárbol.
// El idioma se pasa siempre explícito, porque en `/panel/[id]` manda el del espacio de trabajo
// y no la cabecera del navegador.
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { TIME_ZONE, type AppLocale } from "./locales";
import { loadMessages } from "./messages";

export async function AppIntlProvider({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={await loadMessages(locale)} timeZone={TIME_ZONE}>
      {children}
    </NextIntlClientProvider>
  );
}
