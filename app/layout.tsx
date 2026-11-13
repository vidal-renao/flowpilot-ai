// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import { Suspense } from "react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import "./globals.css";

// El título es el nombre del producto: no se traduce. La descripción y el resto de los
// títulos los pone cada pantalla en su idioma (B7).
export const metadata: Metadata = { title: "FlowPilot AI" };

// `lang` por defecto = idioma por defecto de la aplicación. Cada pantalla marca el suyo en su
// elemento raíz, porque el idioma depende del espacio de trabajo y no de la petición completa.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={DEFAULT_LOCALE} className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <LanguageSwitcher />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
