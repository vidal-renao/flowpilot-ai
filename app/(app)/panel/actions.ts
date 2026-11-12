// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { browserLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type CreateWorkspaceState = { error?: string; ok?: boolean };
export type AcceptPendingState = { error?: string };

const input = z.object({
  name: z.string().trim().min(1).max(120),
  locale: z.enum(["de", "en", "es"]),
});

export async function createWorkspace(_prev: CreateWorkspaceState, formData: FormData): Promise<CreateWorkspaceState> {
  await requireUser(); // la acción se autoriza sola; RLS y la función vuelven a comprobarlo
  const parsed = input.safeParse({ name: formData.get("name"), locale: formData.get("locale") });
  const t = await getTranslations({ locale: await browserLocale(), namespace: "panel.crear" });
  if (!parsed.success) return { error: t("errores.nombre") };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_workspace", { p_name: parsed.data.name, p_locale: parsed.data.locale });
  if (error) return { error: t("errores.crear") };

  revalidatePath("/panel");
  return { ok: true };
}

export async function acceptPendingInvitation(_prev: AcceptPendingState, formData: FormData): Promise<AcceptPendingState> {
  await requireUser();
  const t = await getTranslations({ locale: await browserLocale(), namespace: "panel.pendientes" });
  const id = z.uuid().safeParse(formData.get("invitationId"));
  if (!id.success) return { error: t("errores.invalida") };

  const supabase = await createClient();
  const { data: workspaceId, error } = await supabase.rpc("accept_invitation_by_id", { p_invitation: id.data });
  if (error || !workspaceId) return { error: t("errores.aceptar") };

  revalidatePath("/panel");
  redirect(`/panel/${workspaceId}`);
}
