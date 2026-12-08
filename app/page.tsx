// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { browserLocale } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await browserLocale();
  const t = await getTranslations({ locale, namespace: "portada" });
  return { title: t("titulo"), description: t("descripcion") };
}

export default function Home() {
  return (
    <Suspense fallback={<main className="flex flex-1 flex-col" />}>
      <Portada />
    </Suspense>
  );
}

async function Portada() {
  const locale = await browserLocale();
  const t = await getTranslations({ locale, namespace: "portada" });
  return (
    <main lang={locale} className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-semibold">{t("titulo")}</h1>
      <p className="text-muted">{t("subtitulo")}</p>
      <Link href="/panel" className="rounded-md bg-primary px-4 py-2 text-primary-fg">{t("entrar")}</Link>
    </main>
  );
}
