// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type CreateWorkspaceState = { error?: string; ok?: boolean };

const input = z.object({
  name: z.string().trim().min(1).max(120),
  locale: z.enum(["de", "en", "es"]),
});

export async function createWorkspace(_prev: CreateWorkspaceState, formData: FormData): Promise<CreateWorkspaceState> {
  await requireUser(); // la acción se autoriza sola; RLS y la función vuelven a comprobarlo
  const parsed = input.safeParse({ name: formData.get("name"), locale: formData.get("locale") });
  if (!parsed.success) return { error: "El nombre es obligatorio (máximo 120 caracteres)." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_workspace", { p_name: parsed.data.name, p_locale: parsed.data.locale });
  if (error) return { error: "No se pudo crear el espacio. Inténtalo de nuevo." };

  revalidatePath("/panel");
  return { ok: true };
}
