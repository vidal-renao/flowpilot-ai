// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppFooter } from "@/components/app-footer";
import { LanguageSwitcher } from "@/components/language-switcher";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import "./globals.css";

// El título es el nombre del producto: no se traduce. La descripción y el resto de los
// títulos los pone cada pantalla en su idioma (B7).
export const metadata: Metadata = { title: "FlowPilot AI", other: { google: "notranslate" } };

// `lang` por defecto = idioma por defecto de la aplicación. Cada pantalla marca el suyo en su
// elemento raíz, porque el idioma depende del espacio de trabajo y no de la petición completa.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // `translate="no"`: la aplicación ya se traduce sola (DE/EN/ES). Si el traductor del navegador
    // toca el DOM, rompe los botones y las actualizaciones de React (el selector de idioma "no funcionaba").
    <html lang={DEFAULT_LOCALE} translate="no" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <LanguageSwitcher />
        </Suspense>
        {children}
        <AppFooter />
      </body>
    </html>
  );
}
