// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { retryExecution } from "@/lib/server/executions";

export type RetryState = { error?: string; ok?: boolean };

const schema = z.object({ workspaceId: z.uuid(), executionId: z.uuid() });

const MESSAGES = {
  conflict: "Esta ejecución ya no está fallida. Recarga la página.",
  not_found: "No encuentro esta ejecución.",
  forbidden: "Solo el propietario puede reintentar.",
} as const;

export async function retryAction(_prev: RetryState, formData: FormData): Promise<RetryState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Solicitud no válida." };
  const result = await retryExecution({ actorId: user.id, executionId: parsed.data.executionId });
  if (result.status !== "queued") return { error: MESSAGES[result.status] };
  revalidatePath(`/panel/${parsed.data.workspaceId}/ejecuciones`);
  revalidatePath(`/panel/${parsed.data.workspaceId}/documentos`);
  return { ok: true };
}
