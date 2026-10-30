// © 2026 VIDAL ECOSYSTEM
"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ResetState = { error?: string; info?: string };

export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = z.email().max(254).safeParse(formData.get("email"));
  if (!email.success) return { error: "Introduce un email válido." };

  const origin = (await headers()).get("origin") ?? "http://localhost:3100";
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/nueva-contrasena")}`,
  });

  // Siempre el mismo aviso: no revela si el email tiene cuenta.
  return { info: "Si hay una cuenta con ese email, te hemos enviado un enlace para crear una contraseña nueva." };
}
