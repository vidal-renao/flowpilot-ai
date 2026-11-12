// © 2026 VIDAL ECOSYSTEM
"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { browserLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type AcceptState = { error?: string };

export async function acceptInvitation(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  await requireUser();
  const t = await getTranslations({ locale: await browserLocale(), namespace: "invitacion" });
  const token = z.string().regex(/^[0-9a-f]{64}$/).safeParse(formData.get("token"));
  if (!token.success) return { error: t("errores.enlace") };

  const supabase = await createClient();
  const { data: workspaceId, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !workspaceId) return { error: t("errores.aceptar") };
  redirect(`/panel/${workspaceId}`);
}
