// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AppIntlProvider } from "@/i18n/provider";
import { browserLocale } from "@/i18n/server";
import { ResetForm } from "./reset-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await browserLocale(), namespace: "recuperar" });
  return { title: t("titulo") };
}

export default function RecoverPage() {
  return (
    <Suspense fallback={<main className="flex flex-1 flex-col items-center justify-center gap-6 p-8" aria-busy="true" />}>
      <Recover />
    </Suspense>
  );
}

async function Recover() {
  const locale = await browserLocale();
  const t = await getTranslations({ locale, namespace: "recuperar" });
  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
        <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
        <Suspense fallback={null}>
          <ResetForm />
        </Suspense>
        <Link href="/login" className="text-sm text-zinc-600 underline">{t("volver")}</Link>
      </main>
    </AppIntlProvider>
  );
}
