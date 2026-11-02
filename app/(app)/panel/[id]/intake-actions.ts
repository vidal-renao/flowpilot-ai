// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { generateWebhookSecret } from "@/lib/crypto/secrets";
import { requireUser } from "@/lib/auth";
import { ingestPdf } from "@/lib/intake";
import { sealSecret } from "@/lib/secrets";
import { createClient } from "@/lib/supabase/server";

export type SourceSecretState = { error?: string; url?: string; secret?: string };
export type UploadState = { error?: string; ok?: boolean };

const ws = z.uuid();

async function webhookUrl(sourceId: string): Promise<string> {
  const origin = (await headers()).get("origin") ?? "http://localhost:3100";
  return `${origin}/api/webhooks/${sourceId}`;
}

export async function createSource(_prev: SourceSecretState, formData: FormData): Promise<SourceSecretState> {
  await requireUser();
  const parsed = z.object({ workspaceId: ws, name: z.string().trim().min(1).max(80) }).safeParse({
    workspaceId: formData.get("workspaceId"),
    name: formData.get("name"),
  });
  if (!parsed.success) return { error: "Pon un nombre (máximo 80 caracteres)." };

  const secret = generateWebhookSecret();
  const sealed = sealSecret(secret);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .insert({ workspace_id: parsed.data.workspaceId, name: parsed.data.name, secret_ciphertext: sealed.ciphertext, secret_key_version: sealed.version })
    .select("id")
    .single();
  if (error || !data) return { error: "No se pudo crear la entrada. Solo el propietario puede hacerlo." };

  revalidatePath(`/panel/${parsed.data.workspaceId}`);
  return { url: await webhookUrl(data.id), secret };
}

export async function rotateSource(_prev: SourceSecretState, formData: FormData): Promise<SourceSecretState> {
  await requireUser();
  const parsed = z.object({ workspaceId: ws, sourceId: z.uuid() }).safeParse({
    workspaceId: formData.get("workspaceId"),
    sourceId: formData.get("sourceId"),
  });
  if (!parsed.success) return { error: "Entrada no válida." };

  const secret = generateWebhookSecret();
  const sealed = sealSecret(secret);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .update({ secret_ciphertext: sealed.ciphertext, secret_key_version: sealed.version })
    .eq("id", parsed.data.sourceId)
    .eq("workspace_id", parsed.data.workspaceId)
    .select("id");
  if (error || !data || data.length === 0) return { error: "No se pudo rotar. Solo el propietario puede hacerlo." };

  revalidatePath(`/panel/${parsed.data.workspaceId}`);
  return { url: await webhookUrl(parsed.data.sourceId), secret };
}

export async function setSourceActive(formData: FormData): Promise<void> {
  await requireUser();
  const parsed = z.object({ workspaceId: ws, sourceId: z.uuid(), active: z.enum(["true", "false"]) }).safeParse({
    workspaceId: formData.get("workspaceId"),
    sourceId: formData.get("sourceId"),
    active: formData.get("active"),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .from("sources")
    .update({ active: parsed.data.active === "true" })
    .eq("id", parsed.data.sourceId)
    .eq("workspace_id", parsed.data.workspaceId);
  revalidatePath(`/panel/${parsed.data.workspaceId}`);
}

const UPLOAD_ERRORS: Record<string, string> = {
  too_large: "El PDF supera el tamaño máximo (10 MB).",
  not_pdf: "El archivo no es un PDF.",
  empty: "El archivo está vacío.",
  forbidden: "Solo el propietario o un editor pueden subir documentos.",
  storage: "No se pudo guardar el archivo. Inténtalo de nuevo.",
  internal: "No se pudo registrar el documento. Inténtalo de nuevo.",
};

export async function uploadDocument(_prev: UploadState, formData: FormData): Promise<UploadState> {
  const user = await requireUser();
  const workspaceId = ws.safeParse(formData.get("workspaceId"));
  const file = formData.get("file");
  if (!workspaceId.success || !(file instanceof File)) return { error: "Elige un PDF." };

  // Comprobación previa con la sesión del usuario (RLS); ingest_document lo vuelve a comprobar.
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc("has_role", { ws: workspaceId.data, roles: ["owner", "editor"] });
  if (!allowed) return { error: UPLOAD_ERRORS.forbidden };

  const result = await ingestPdf({
    workspaceId: workspaceId.data,
    origin: { uploadedBy: user.id },
    fileName: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (!result.ok) return { error: UPLOAD_ERRORS[result.reason] ?? UPLOAD_ERRORS.internal };

  revalidatePath(`/panel/${workspaceId.data}`);
  revalidatePath(`/panel/${workspaceId.data}/documentos`);
  return { ok: true };
}
