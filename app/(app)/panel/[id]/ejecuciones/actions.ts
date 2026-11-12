// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { workspaceLocale } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { retryExecution } from "@/lib/server/executions";

export type RetryState = { error?: string; ok?: boolean };

const schema = z.object({ workspaceId: z.uuid(), executionId: z.uuid() });

export async function retryAction(_prev: RetryState, formData: FormData): Promise<RetryState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: "ejecuciones.reintentar" });
    return { error: t("errores.solicitud") };
  }
  const locale = await workspaceLocale(parsed.data.workspaceId);
  const t = await getTranslations({ locale, namespace: "ejecuciones.reintentar" });
  const result = await retryExecution({ actorId: user.id, executionId: parsed.data.executionId });
  if (result.status !== "queued") return { error: t(`errores.${result.status}`) };
  revalidatePath(`/panel/${parsed.data.workspaceId}/ejecuciones`);
  revalidatePath(`/panel/${parsed.data.workspaceId}/documentos`);
  return { ok: true };
}
