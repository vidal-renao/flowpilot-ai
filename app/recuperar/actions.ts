// © 2026 VIDAL ECOSYSTEM
"use server";

import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { browserLocale } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";

export type ResetState = { error?: string; info?: string };

export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const t = await getTranslations({ locale: await browserLocale(), namespace: "recuperar" });
  const email = z.email().max(254).safeParse(formData.get("email"));
  if (!email.success) return { error: t("errores.email") };

  const origin = (await headers()).get("origin") ?? "http://localhost:3100";
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/nueva-contrasena")}`,
  });

  // Siempre el mismo aviso: no revela si el email tiene cuenta (usuarios compartidos con otras apps).
  return { info: t("avisos.enviado", { email: email.data }) };
}
