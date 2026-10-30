// © 2026 VIDAL ECOSYSTEM
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type NewPasswordState = { error?: string };

const input = z
  .object({ password: z.string().min(8).max(128), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"] });

export async function updatePassword(_prev: NewPasswordState, formData: FormData): Promise<NewPasswordState> {
  await requireUser();
  const parsed = input.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: "Las contraseñas deben coincidir y tener al menos 8 caracteres." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "No se pudo cambiar la contraseña. Pide un enlace nuevo e inténtalo otra vez." };

  redirect("/panel");
}
