// © 2026 VIDAL ECOSYSTEM
"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; info?: string };

const credentials = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(128),
});

function read(formData: FormData) {
  return credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = read(formData);
  if (!parsed.success) return { error: "Introduce un email válido y una contraseña de al menos 8 caracteres." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email o contraseña incorrectos, o cuenta sin confirmar." };

  redirect(safeNext(formData.get("next")));
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = read(formData);
  if (!parsed.success) return { error: "Introduce un email válido y una contraseña de al menos 8 caracteres." };

  const origin = (await headers()).get("origin") ?? "http://localhost:3100";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${origin}/auth/confirm` },
  });
  // Mismo mensaje exista o no la cuenta, para no revelar qué emails están registrados.
  const neutral: AuthState = {
    info: "Si el email es válido, te hemos enviado un enlace para confirmar la cuenta. Si ya tienes cuenta, usa «Ya tengo cuenta».",
  };
  if (error) return error.code === "user_already_exists" ? neutral : { error: "No se pudo crear la cuenta. Inténtalo de nuevo más tarde." };
  if (data.session) redirect(safeNext(formData.get("next")));
  return neutral;
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
