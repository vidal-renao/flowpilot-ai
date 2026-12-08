// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { workspaceLocale } from "@/i18n/server";
import { generateWebhookSecret } from "@/lib/crypto/secrets";
import { requireUser } from "@/lib/auth";
import { getServerEnv } from "@/lib/env";
import { ingestPdf } from "@/lib/intake";
import { uploadStage, type UploadStage } from "@/lib/intake-progress";
import { sealSecret } from "@/lib/secrets";
import { createClient } from "@/lib/supabase/server";

export type SourceSecretState = { error?: string; url?: string; secret?: string };
export type UploadState = { error?: string; uploaded?: { documentId: string; executionId: string } };

const ws = z.uuid();

/** Los mensajes salen en el idioma del espacio; sin espacio fiable, en el idioma por defecto. */
async function entradas(workspaceId: unknown) {
  const parsed = ws.safeParse(workspaceId);
  const locale = parsed.success ? await workspaceLocale(parsed.data) : DEFAULT_LOCALE;
  return getTranslations({ locale, namespace: "espacio.entradas" });
}

async function subir(workspaceId: unknown) {
  const parsed = ws.safeParse(workspaceId);
  const locale = parsed.success ? await workspaceLocale(parsed.data) : DEFAULT_LOCALE;
  return getTranslations({ locale, namespace: "espacio.subir" });
}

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
  if (!parsed.success) return { error: (await entradas(formData.get("workspaceId")))("errores.nombre") };

  const secret = generateWebhookSecret();
  const sealed = sealSecret(secret);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .insert({ workspace_id: parsed.data.workspaceId, name: parsed.data.name, secret_ciphertext: sealed.ciphertext, secret_key_version: sealed.version })
    .select("id")
    .single();
  if (error || !data) return { error: (await entradas(parsed.data.workspaceId))("errores.crear") };

  revalidatePath(`/panel/${parsed.data.workspaceId}`);
  return { url: await webhookUrl(data.id), secret };
}

export async function rotateSource(_prev: SourceSecretState, formData: FormData): Promise<SourceSecretState> {
  await requireUser();
  const parsed = z.object({ workspaceId: ws, sourceId: z.uuid() }).safeParse({
    workspaceId: formData.get("workspaceId"),
    sourceId: formData.get("sourceId"),
  });
  if (!parsed.success) return { error: (await entradas(formData.get("workspaceId")))("errores.invalida") };

  const secret = generateWebhookSecret();
  const sealed = sealSecret(secret);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .update({ secret_ciphertext: sealed.ciphertext, secret_key_version: sealed.version })
    .eq("id", parsed.data.sourceId)
    .eq("workspace_id", parsed.data.workspaceId)
    .select("id");
  if (error || !data || data.length === 0) return { error: (await entradas(parsed.data.workspaceId))("errores.rotar") };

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

/** Motivos de fallo de `ingestPdf` con mensaje propio. */
const UPLOAD_REASONS = ["too_large", "not_pdf", "empty", "forbidden", "storage", "internal"] as const;
type UploadReason = (typeof UPLOAD_REASONS)[number];

function isUploadReason(value: string): value is UploadReason {
  return (UPLOAD_REASONS as readonly string[]).includes(value);
}

export async function uploadDocument(_prev: UploadState, formData: FormData): Promise<UploadState> {
  const user = await requireUser();
  const workspaceId = ws.safeParse(formData.get("workspaceId"));
  const file = formData.get("file");
  if (!workspaceId.success || !(file instanceof File)) {
    return { error: (await subir(formData.get("workspaceId")))("errores.elige") };
  }
  const t = await subir(workspaceId.data);

  // Comprobación previa con la sesión del usuario (RLS); ingest_document lo vuelve a comprobar.
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc("has_role", { ws: workspaceId.data, roles: ["owner", "editor"] });
  if (!allowed) return { error: t("errores.forbidden") };

  const result = await ingestPdf({
    workspaceId: workspaceId.data,
    origin: { uploadedBy: user.id },
    fileName: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (!result.ok) {
    const values = { mb: getServerEnv().WEBHOOK_MAX_FILE_MB };
    return { error: isUploadReason(result.reason) ? t(`errores.${result.reason}`, values) : t("errores.internal") };
  }

  revalidatePath(`/panel/${workspaceId.data}`);
  revalidatePath(`/panel/${workspaceId.data}/documentos`);
  return { uploaded: { documentId: result.documentId, executionId: result.executionId } };
}

/** Spec 009: etapa de una ejecución, leída con la sesión del usuario (RLS). `null` si no la puede ver. */
export async function uploadProgress(workspaceId: string, executionId: string): Promise<UploadStage | null> {
  await requireUser();
  const parsed = z.object({ workspaceId: ws, executionId: z.uuid() }).safeParse({ workspaceId, executionId });
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("executions")
    .select("status, attempt")
    .eq("id", parsed.data.executionId)
    .eq("workspace_id", parsed.data.workspaceId)
    .maybeSingle();
  return data ? uploadStage(data) : null;
}
