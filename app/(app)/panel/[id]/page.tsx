// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { AppIntlProvider } from "@/i18n/provider";
import { workspaceLocale } from "@/i18n/server";
import { aiConsentView } from "@/lib/ai/consent";
import { requireUser } from "@/lib/auth";
import { getServerEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/supabase/database.types";
import { LOCALE_NAMES, LOCALES } from "@/i18n/locales";
import { revokeInvitation, setAiConsent, setWorkspaceLocale } from "./actions";
import { InviteForm, RenewInvitation } from "./invite-form";
import { setSourceActive } from "./intake-actions";
import { CreateSourceForm, RotateSourceButton, UploadForm } from "./intake-forms";

export async function generateMetadata({ params }: PageProps<"/panel/[id]">): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations({ locale: await workspaceLocale(id), namespace: "espacio" });
  return { title: t("titulo") };
}

/** Acciones del registro con texto propio; cualquier otra se muestra con su código. */
const AUDIT_ACTIONS = [
  "workspace.created",
  "workspace.updated",
  "workspace.retention_changed",
  "ai_consent.granted",
  "ai_consent.revoked",
  "member.added",
  "member.role_changed",
  "member.removed",
  "invitation.created",
  "invitation.accepted",
  "invitation.revoked",
  "source.created",
  "source.rotated",
  "source.disabled",
  "source.enabled",
  "document.received",
  "document.corrected",
  "document.approved",
  "document.rejected",
  "document.categorized",
] as const;
type AuditAction = (typeof AUDIT_ACTIONS)[number];

function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}

export default function WorkspacePage({ params }: PageProps<"/panel/[id]">) {
  return (
    <Suspense fallback={<main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-8" aria-busy="true" />}>
      <WorkspaceDetail params={params} />
    </Suspense>
  );
}

async function WorkspaceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const user = await requireUser();
  const locale = await workspaceLocale(id);
  const [t, tc, format] = await Promise.all([
    getTranslations({ locale, namespace: "espacio" }),
    getTranslations({ locale, namespace: "comun" }),
    getFormatter({ locale }),
  ]);
  const supabase = await createClient();
  const { data: ws } = await supabase
    .from("workspaces")
    .select("id, name, locale, retention_days, ai_external_consent_at, memberships(user_id, role, created_at)")
    .eq("id", id)
    .maybeSingle();
  if (!ws) notFound(); // no existe o no eres miembro (RLS)

  const myRole = ws.memberships.find((m) => m.user_id === user.id)?.role;
  const isOwner = myRole === "owner";
  const ai = aiConsentView(getServerEnv().AI_PROVIDER, ws.ai_external_consent_at);
  const role = (value: MemberRole) => tc(`roles.${value}`);
  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "short" });

  return (
    <AppIntlProvider locale={locale}>
      <main lang={locale} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-8">
        <Link href="/panel" className="text-sm text-zinc-600 underline">{tc("volverEspacios")}</Link>
        <div className="flex flex-col gap-8">
          <header>
            <h1 className="text-2xl font-semibold">{ws.name}</h1>
            <p className="text-sm text-zinc-500">
              {t("meta", {
                idioma: ws.locale.toUpperCase(),
                dias: ws.retention_days,
                rol: myRole ? role(myRole) : tc("vacio"),
              })}
            </p>
          </header>

          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">{t("miembros.titulo")}</h2>
            <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
              {ws.memberships.map((m) => (
                <li key={m.user_id} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span>
                    {m.user_id === user.id
                      ? t("miembros.tu", { email: user.email ?? t("miembros.sinEmail") })
                      : t("miembros.otro", { id: m.user_id.slice(0, 8) })}
                  </span>
                  <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs">{role(m.role)}</span>
                </li>
              ))}
            </ul>
          </section>

          {isOwner ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-medium">{t("idioma.titulo")}</h2>
              <p className="text-sm text-zinc-600">{t("idioma.explicacion")}</p>
              <form action={setWorkspaceLocale} className="flex items-center gap-2">
                <input type="hidden" name="workspaceId" value={ws.id} />
                <label htmlFor="ws-locale" className="sr-only">{t("idioma.etiqueta")}</label>
                <select id="ws-locale" name="locale" defaultValue={ws.locale} className="rounded-md border border-zinc-300 px-3 py-2 text-sm">
                  {LOCALES.map((l) => (
                    <option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>
                  ))}
                </select>
                <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 text-sm">{t("idioma.guardar")}</button>
              </form>
            </section>
          ) : null}

          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">{t("ia.titulo")}</h2>
            <p className="text-sm text-zinc-600">{t(`ia.${ai.explanation}`)}</p>
            {ai.status === "aceptado" && ws.ai_external_consent_at ? (
              <p className="text-sm text-emerald-700">{t("ia.aceptado", { fecha: when(ws.ai_external_consent_at) })}</p>
            ) : null}
            {ai.status === "desactivada" ? <p className="text-sm text-amber-700">{t("ia.desactivada")}</p> : null}
            {isOwner && ai.action ? (
              <form action={setAiConsent}>
                <input type="hidden" name="workspaceId" value={ws.id} />
                <input type="hidden" name="accept" value={ai.action === "retirar" ? "no" : "yes"} />
                <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 text-sm">
                  {t(`ia.${ai.action}`)}
                </button>
              </form>
            ) : null}
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">{t("documentos.titulo")}</h2>
              <div className="flex gap-4">
                <Link href={`/panel/${ws.id}/revision`} className="text-sm underline">{t("documentos.revision")}</Link>
                <Link href={`/panel/${ws.id}/ejecuciones`} className="text-sm underline">{t("documentos.ejecuciones")}</Link>
                <Link href={`/panel/${ws.id}/documentos`} className="text-sm underline">{t("documentos.ver")}</Link>
                {myRole === "owner" || myRole === "editor" ? (
                  <a href={`/api/exports/${ws.id}/csv`} className="text-sm underline" download>
                    {t("documentos.csv")}
                  </a>
                ) : null}
              </div>
            </div>
            {myRole === "owner" || myRole === "editor" ? <UploadForm workspaceId={ws.id} /> : null}
          </section>

          {isOwner ? (
            <Suspense fallback={null}>
              <SourcesSection workspaceId={ws.id} />
            </Suspense>
          ) : null}

          {isOwner ? (
            <Suspense fallback={null}>
              <OwnerSections workspaceId={ws.id} />
            </Suspense>
          ) : null}
        </div>
      </main>
    </AppIntlProvider>
  );
}

async function OwnerSections({ workspaceId }: { workspaceId: string }) {
  const locale = await workspaceLocale(workspaceId);
  const [t, tc, format] = await Promise.all([
    getTranslations({ locale, namespace: "espacio" }),
    getTranslations({ locale, namespace: "comun" }),
    getFormatter({ locale }),
  ]);
  const supabase = await createClient();
  const [{ data: invitations }, { data: events }] = await Promise.all([
    supabase
      .from("invitations")
      .select("id, email, role, expires_at")
      .eq("workspace_id", workspaceId)
      .is("accepted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("audit_log")
      .select("id, action, actor_id, details, created_at")
      .eq("workspace_id", workspaceId)
      .order("id", { ascending: false })
      .limit(20),
  ]);

  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "short" });

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("invitar.titulo")}</h2>
        <InviteForm workspaceId={workspaceId} />
        {invitations && invitations.length > 0 ? (
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-col gap-2 px-4 py-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <span>{t("invitar.fila", { email: inv.email, rol: tc(`roles.${inv.role}`), fecha: when(inv.expires_at) })}</span>
                  <div className="flex items-start gap-4">
                    <RenewInvitation workspaceId={workspaceId} email={inv.email} role={inv.role} />
                    <form action={revokeInvitation}>
                      <input type="hidden" name="workspaceId" value={workspaceId} />
                      <input type="hidden" name="invitationId" value={inv.id} />
                      <button type="submit" className="text-red-700 underline">{t("invitar.retirar")}</button>
                    </form>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("registro.titulo")}</h2>
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 text-sm">
          {(events ?? []).map((e) => (
            <li key={e.id} className="flex justify-between px-4 py-2">
              <span>{isAuditAction(e.action) ? t(`registro.acciones.${e.action}`) : e.action}</span>
              <span className="text-zinc-500">{when(e.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

async function SourcesSection({ workspaceId }: { workspaceId: string }) {
  const locale = await workspaceLocale(workspaceId);
  const [t, format] = await Promise.all([
    getTranslations({ locale, namespace: "espacio" }),
    getFormatter({ locale }),
  ]);
  const supabase = await createClient();
  const { data: sources } = await supabase
    .from("sources")
    .select("id, name, active, last_used_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: true });

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">{t("entradas.titulo")}</h2>
      <p className="text-sm text-zinc-600">{t("entradas.explicacion")}</p>
      <CreateSourceForm workspaceId={workspaceId} />
      {sources && sources.length > 0 ? (
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 text-sm">
          {sources.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-4 px-4 py-2">
              <div>
                <p className="font-medium">
                  {s.name} {s.active ? null : <span className="text-amber-700">{t("entradas.desactivada")}</span>}
                </p>
                <p className="text-xs text-zinc-500">
                  /api/webhooks/{s.id} ·{" "}
                  {t("entradas.ultimoUso", {
                    cuando: s.last_used_at
                      ? format.dateTime(new Date(s.last_used_at), { dateStyle: "short", timeStyle: "short" })
                      : t("entradas.nunca"),
                  })}
                </p>
              </div>
              <div className="flex items-start gap-4">
                <RotateSourceButton workspaceId={workspaceId} sourceId={s.id} />
                <form action={setSourceActive}>
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  <input type="hidden" name="sourceId" value={s.id} />
                  <input type="hidden" name="active" value={s.active ? "false" : "true"} />
                  <button type="submit" className={s.active ? "text-red-700 underline" : "underline"}>
                    {s.active ? t("entradas.desactivar") : t("entradas.activar")}
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
