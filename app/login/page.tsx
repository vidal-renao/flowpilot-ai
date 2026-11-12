// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AppIntlProvider } from "@/i18n/provider";
import { browserLocale } from "@/i18n/server";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await browserLocale(), namespace: "login" });
  return { title: t("titulo") };
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="flex flex-1 flex-col items-center justify-center gap-6 p-8" aria-busy="true" />}>
      <Login />
    </Suspense>
  );
}

async function Login() {
  const locale = await browserLocale();
  const t = await getTranslations({ locale, namespace: "portada" });
  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
        <h1 className="text-2xl font-semibold">{t("titulo")}</h1>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </main>
    </AppIntlProvider>
  );
}
