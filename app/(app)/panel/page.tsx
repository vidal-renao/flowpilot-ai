// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import type { AppLocale } from "@/i18n/locales";
import { AppIntlProvider } from "@/i18n/provider";
import { browserLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "../../login/actions";
import { CreateWorkspaceForm } from "./create-workspace-form";
import { AcceptPendingButton } from "./pending-invitation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await browserLocale(), namespace: "panel" });
  return { title: t("titulo") };
}

export default function PanelPage() {
  return (
    <Suspense fallback={<main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-8" aria-busy="true" />}>
      <PanelShell />
    </Suspense>
  );
}

async function PanelShell() {
  const locale = await browserLocale();
  const [t, tc] = await Promise.all([
    getTranslations({ locale, namespace: "panel" }),
    getTranslations({ locale, namespace: "comun" }),
  ]);
  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-8">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">{t("encabezado")}</h1>
          <form action={signOut}>
            <button type="submit" className="text-sm text-zinc-600 underline">{tc("salir")}</button>
          </form>
        </header>
        <Suspense fallback={null}>
          <PendingInvitations locale={locale} />
        </Suspense>
        <CreateWorkspaceForm />
        <Suspense fallback={<p className="text-zinc-500" aria-busy="true">…</p>}>
          <WorkspaceList locale={locale} />
        </Suspense>
      </main>
    </AppIntlProvider>
  );
}

async function WorkspaceList({ locale }: { locale: AppLocale }) {
  const [t, tc] = await Promise.all([
    getTranslations({ locale, namespace: "panel" }),
    getTranslations({ locale, namespace: "comun" }),
  ]);
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .select("id, name, locale, created_at, memberships(user_id, role)")
    .order("created_at", { ascending: false });

  if (error) return <p role="alert" className="text-red-700">{t("errorCarga")}</p>;

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-zinc-500">{t("sesion", { cuenta: user.email ?? user.id })}</p>
      {data.length === 0 ? (
        <p className="text-zinc-600">{t("sinEspacios")}</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
          {data.map((ws) => {
            const mine = ws.memberships.find((m) => m.user_id === user.id);
            return (
              <li key={ws.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <Link href={`/panel/${ws.id}`} className="font-medium underline-offset-2 hover:underline">{ws.name}</Link>
                  <p className="text-sm text-zinc-500">
                    {ws.locale.toUpperCase()} · {t("miembros", { total: ws.memberships.length })}
                  </p>
                </div>
                <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs">
                  {mine ? tc(`roles.${mine.role}`) : tc("vacio")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

async function PendingInvitations({ locale }: { locale: AppLocale }) {
  const [t, tc] = await Promise.all([
    getTranslations({ locale, namespace: "panel.pendientes" }),
    getTranslations({ locale, namespace: "comun" }),
  ]);
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_pending_invitations");
  if (!data || data.length === 0) return null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-emerald-300 bg-emerald-50 p-4">
      <h2 className="font-medium">{t("titulo")}</h2>
      <ul className="flex flex-col gap-2">
        {data.map((inv) => (
          <li key={inv.id} className="flex items-center justify-between gap-4 text-sm">
            <span>
              {t.rich("invita", {
                espacio: inv.workspace_name,
                rol: tc(`roles.${inv.role}`),
                destacado: (chunks) => <strong>{chunks}</strong>,
              })}
            </span>
            <AcceptPendingButton invitationId={inv.id} />
          </li>
        ))}
      </ul>
    </section>
  );
}
