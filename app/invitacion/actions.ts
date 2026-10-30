// © 2026 VIDAL ECOSYSTEM
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type AcceptState = { error?: string };

export async function acceptInvitation(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  await requireUser();
  const token = z.string().regex(/^[0-9a-f]{64}$/).safeParse(formData.get("token"));
  if (!token.success) return { error: "El enlace no es válido." };

  const supabase = await createClient();
  const { data: workspaceId, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !workspaceId) {
    return { error: "No se pudo aceptar: el enlace ha caducado, ya se usó o es para otro email." };
  }
  redirect(`/panel/${workspaceId}`);
}
