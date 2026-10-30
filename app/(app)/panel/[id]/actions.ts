// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const workspaceId = z.uuid();

export type InviteState = { error?: string; link?: string };

const inviteInput = z.object({
  workspaceId,
  email: z.email().max(254),
  role: z.enum(["editor", "reviewer"]),
});

export async function createInvitation(_prev: InviteState, formData: FormData): Promise<InviteState> {
  await requireUser();
  const parsed = inviteInput.safeParse({
    workspaceId: formData.get("workspaceId"),
    email: formData.get("email"),
    role: formData.get("role"),
  });
  if (!parsed.success) return { error: "Revisa el email y el rol." };

  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_workspace: parsed.data.workspaceId,
    p_email: parsed.data.email,
    p_role: parsed.data.role,
  });
  if (error || !token) return { error: "No se pudo crear la invitación. Solo el propietario puede invitar." };

  const origin = (await headers()).get("origin") ?? "http://localhost:3100";
  revalidatePath(`/panel/${parsed.data.workspaceId}`);
  return { link: `${origin}/invitacion?token=${encodeURIComponent(token)}` };
}

export async function revokeInvitation(formData: FormData): Promise<void> {
  await requireUser();
  const parsed = z.object({ workspaceId, invitationId: z.uuid() }).safeParse({
    workspaceId: formData.get("workspaceId"),
    invitationId: formData.get("invitationId"),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from("invitations").delete().eq("id", parsed.data.invitationId).eq("workspace_id", parsed.data.workspaceId);
  revalidatePath(`/panel/${parsed.data.workspaceId}`);
}

export async function setAiConsent(formData: FormData): Promise<void> {
  await requireUser();
  const parsed = z.object({ workspaceId, accept: z.enum(["yes", "no"]) }).safeParse({
    workspaceId: formData.get("workspaceId"),
    accept: formData.get("accept"),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  // La fecha y el autor los sella un trigger en la base de datos; aquí solo se marca o desmarca.
  await supabase
    .from("workspaces")
    .update({ ai_external_consent_at: parsed.data.accept === "yes" ? new Date().toISOString() : null })
    .eq("id", parsed.data.workspaceId);
  revalidatePath(`/panel/${parsed.data.workspaceId}`);
}
