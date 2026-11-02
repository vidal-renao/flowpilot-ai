// © 2026 VIDAL ECOSYSTEM
// Ingesta común (webhook y subida manual): validar → subir a Storage → registrar documento, ejecución y job.
import "server-only";
import { randomUUID } from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { createAdminClient, DOCUMENTS_BUCKET } from "@/lib/supabase/admin";
import { isPdf, safeFileName, sha256Hex } from "@/lib/webhook/verify";

export type IntakeOrigin = { sourceId: string; uploadedBy?: never } | { uploadedBy: string; sourceId?: never };

export type IntakeResult =
  | { ok: true; documentId: string; executionId: string }
  | { ok: false; reason: "too_large" | "not_pdf" | "empty" | "forbidden" | "storage" | "internal" };

export function maxBytes(): number {
  return getServerEnv().WEBHOOK_MAX_FILE_MB * 1024 * 1024;
}

export async function ingestPdf(input: {
  workspaceId: string;
  origin: IntakeOrigin;
  fileName: string | null;
  bytes: Uint8Array;
}): Promise<IntakeResult> {
  const { bytes } = input;
  if (bytes.length === 0) return { ok: false, reason: "empty" };
  if (bytes.length > maxBytes()) return { ok: false, reason: "too_large" };
  if (!isPdf(bytes)) return { ok: false, reason: "not_pdf" };

  const admin = createAdminClient();
  const documentId = randomUUID();
  const path = `${input.workspaceId}/${documentId}.pdf`;

  const upload = await admin.storage.from(DOCUMENTS_BUCKET).upload(path, bytes, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (upload.error) {
    console.error("[intake] storage upload failed", { workspaceId: input.workspaceId, documentId });
    return { ok: false, reason: "storage" };
  }

  const { data: executionId, error } = await admin.rpc("ingest_document", {
    p_document: documentId,
    p_workspace: input.workspaceId,
    p_source: input.origin.sourceId ?? null,
    p_uploaded_by: input.origin.uploadedBy ?? null,
    p_original: safeFileName(input.fileName),
    p_size: bytes.length,
    p_sha256: sha256Hex(bytes),
  });

  if (error || !executionId) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove([path]); // no dejar ficheros huérfanos
    console.error("[intake] ingest_document failed", { workspaceId: input.workspaceId, documentId, code: error?.code });
    return { ok: false, reason: error?.code === "42501" ? "forbidden" : "internal" };
  }
  return { ok: true, documentId, executionId };
}
