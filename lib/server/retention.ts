// © 2026 VIDAL ECOSYSTEM
// Purga por retención (ADR-0005, bloque B9). La base vacía los datos y devuelve las rutas
// de los PDF; el borrado del objeto en Storage solo se puede hacer desde aquí.
// Orden a propósito: primero se borra el objeto, después se marca. Si el borrado falla,
// el documento sigue siendo candidato y la siguiente pasada vuelve a intentarlo.
import "server-only";
import { z } from "zod";
import { createAdminClient, DOCUMENTS_BUCKET } from "@/lib/supabase/admin";

/** Cuántos objetos se piden a Storage por llamada. */
const STORAGE_BATCH = 100;

export const purgeBody = z.object({
  workspaceId: z.uuid().optional(),
  limit: z.coerce.number().int().positive().max(5000).optional(),
  dryRun: z.boolean().optional(),
});

export const purgeSummary = z.object({
  dryRun: z.boolean(),
  documentsCleared: z.number().int().nonnegative(),
  executionsDeleted: z.number().int().nonnegative(),
  storage: z.array(z.object({ workspaceId: z.uuid(), documentId: z.uuid(), path: z.string().min(1) })),
});

export type PurgeSummary = z.infer<typeof purgeSummary>;

export type PurgeReport = {
  dryRun: boolean;
  documentsCleared: number;
  executionsDeleted: number;
  storageDeleted: number;
  storagePending: number;
};

export type PurgeResult = { status: "ok"; report: PurgeReport } | { status: "internal" };

export interface RetentionStore {
  /** `flowpilot.purge_expired`: vacía datos, borra ejecuciones y devuelve los PDF a borrar. */
  purge(input: { workspaceId: string | null; limit: number; dryRun: boolean }): Promise<PurgeSummary | null>;
  /** Borra objetos del bucket privado. `false` = el lote no se pudo borrar. */
  removeObjects(paths: string[]): Promise<boolean>;
  /** `flowpilot.mark_storage_purged`: confirma los PDF que ya no están. */
  markStoragePurged(documentIds: string[]): Promise<number | null>;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function runPurge(input: z.infer<typeof purgeBody>, store: RetentionStore = supabaseStore()): Promise<PurgeResult> {
  const summary = await store.purge({
    workspaceId: input.workspaceId ?? null,
    limit: input.limit ?? 500,
    dryRun: input.dryRun ?? false,
  });
  if (!summary) return { status: "internal" };

  const base = {
    dryRun: summary.dryRun,
    documentsCleared: summary.documentsCleared,
    executionsDeleted: summary.executionsDeleted,
  };
  if (summary.dryRun) {
    return { status: "ok", report: { ...base, storageDeleted: 0, storagePending: summary.storage.length } };
  }

  const removed: string[] = [];
  for (const batch of chunk(summary.storage, STORAGE_BATCH)) {
    if (await store.removeObjects(batch.map((item) => item.path))) {
      removed.push(...batch.map((item) => item.documentId));
    } else {
      console.error("[retention] storage remove failed", { count: batch.length });
    }
  }

  let marked = 0;
  if (removed.length > 0) {
    const result = await store.markStoragePurged(removed);
    if (result === null) return { status: "internal" };
    marked = result;
  }

  return {
    status: "ok",
    report: { ...base, storageDeleted: marked, storagePending: summary.storage.length - removed.length },
  };
}

function supabaseStore(): RetentionStore {
  const admin = createAdminClient();
  return {
    async purge(input) {
      const { data, error } = await admin.rpc("purge_expired", {
        p_workspace: input.workspaceId,
        p_limit: input.limit,
        p_dry_run: input.dryRun,
      });
      if (error) {
        console.error("[retention] purge_expired failed", { code: error.code });
        return null;
      }
      const parsed = purgeSummary.safeParse(data);
      if (!parsed.success) {
        console.error("[retention] purge_expired devolvió un resultado inesperado");
        return null;
      }
      return parsed.data;
    },
    async removeObjects(paths) {
      const { error } = await admin.storage.from(DOCUMENTS_BUCKET).remove(paths);
      return !error;
    },
    async markStoragePurged(documentIds) {
      const { data, error } = await admin.rpc("mark_storage_purged", { p_documents: documentIds });
      if (error || typeof data !== "number") {
        console.error("[retention] mark_storage_purged failed", { code: error?.code });
        return null;
      }
      return data;
    },
  };
}
