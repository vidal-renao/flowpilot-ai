// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import type { AppLocale } from "@/i18n/locales";
import { AppIntlProvider } from "@/i18n/provider";
import { browserLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { NewPasswordForm } from "./new-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await browserLocale(), namespace: "nuevaContrasena" });
  return { title: t("titulo") };
}

export default function NewPasswordPage() {
  return (
    <Suspense fallback={<main className="flex flex-1 flex-col items-center justify-center gap-6 p-8" aria-busy="true" />}>
      <NewPassword />
    </Suspense>
  );
}

async function NewPassword() {
  const locale = await browserLocale();
  const t = await getTranslations({ locale, namespace: "nuevaContrasena" });
  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
        <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
        <Suspense fallback={<p className="text-zinc-500" aria-busy="true">…</p>}>
          <Gate locale={locale} />
        </Suspense>
      </main>
    </AppIntlProvider>
  );
}

async function Gate({ locale }: { locale: AppLocale }) {
  const t = await getTranslations({ locale, namespace: "nuevaContrasena" });
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="text-center text-zinc-600">
        {t.rich("caducado", {
          enlace: (chunks) => (
            <Link href="/recuperar" className="underline">
              {chunks}
            </Link>
          ),
        })}
      </p>
    );
  }
  return (
    <>
      <p className="text-sm text-zinc-600">{t("cuenta", { cuenta: user.email ?? user.id })}</p>
      <NewPasswordForm />
    </>
  );
}
