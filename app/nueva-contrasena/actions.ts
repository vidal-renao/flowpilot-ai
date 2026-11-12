// © 2026 VIDAL ECOSYSTEM
"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { browserLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type NewPasswordState = { error?: string };

const input = z
  .object({ password: z.string().min(8).max(128), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"] });

export async function updatePassword(_prev: NewPasswordState, formData: FormData): Promise<NewPasswordState> {
  await requireUser();
  const t = await getTranslations({ locale: await browserLocale(), namespace: "nuevaContrasena" });
  const parsed = input.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: t("errores.coincidir") };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: t("errores.cambio") };

  redirect("/panel");
}
