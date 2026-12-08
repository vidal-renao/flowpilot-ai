// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import type { AppLocale } from "@/i18n/locales";
import { AppIntlProvider } from "@/i18n/provider";
import { browserLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { AcceptForm } from "./accept-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await browserLocale(), namespace: "invitacion" });
  return { title: t("titulo"), referrer: "no-referrer" };
}

export default function InvitationPage({ searchParams }: PageProps<"/invitacion">) {
  return (
    <Suspense
      fallback={<main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center" aria-busy="true" />}
    >
      <InvitationShell searchParams={searchParams} />
    </Suspense>
  );
}

async function InvitationShell({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const locale = await browserLocale();
  const t = await getTranslations({ locale, namespace: "invitacion" });
  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
        <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
        <Suspense fallback={<p className="text-subtle" aria-busy="true">…</p>}>
          <Invitation searchParams={searchParams} locale={locale} />
        </Suspense>
      </main>
    </AppIntlProvider>
  );
}

async function Invitation({
  searchParams,
  locale,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: AppLocale;
}) {
  const t = await getTranslations({ locale, namespace: "invitacion" });
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && /^[0-9a-f]{64}$/.test(raw) ? raw : null;
  if (!token) return <p className="text-danger-fg">{t("enlaceInvalido")}</p>;

  const user = await getCurrentUser();
  if (!user) {
    const next = `/invitacion?token=${token}`;
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-muted">{t("entra")}</p>
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="rounded-md bg-primary px-4 py-2 text-primary-fg">
          {t("entrarCta")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-muted">{t("teUnes", { cuenta: user.email ?? t("tuCuenta") })}</p>
      <AcceptForm token={token} />
    </div>
  );
}
