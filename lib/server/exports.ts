// © 2026 VIDAL ECOSYSTEM
// Exportación CSV de lo aprobado (spec 005, REQ-B5-10 y 11; ADR-0004, ADR-0011).
// Lee con la sesión del usuario (RLS) y marca por `service_role`, que vuelve a comprobar el rol.
import "server-only";
import { buildCsv, csvFileName, type ExportRow } from "@/lib/export/csv";
import { effectiveInvoice } from "@/lib/review/corrections";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type ApprovedDocument = {
  id: string;
  original_name: string;
  extracted: Json | null;
  reviewed: Json | null;
  reviewed_at: string | null;
  category: string | null;
};

export interface ExportStore {
  /** Con la sesión del usuario: null si no existe o no es miembro (RLS). */
  getWorkspace(workspaceId: string): Promise<{ id: string; name: string } | null>;
  canExport(workspaceId: string): Promise<boolean>;
  listApproved(workspaceId: string, includeExported: boolean): Promise<ApprovedDocument[]>;
  markExported(args: { actorId: string; workspaceId: string; ids: string[] }): Promise<number>;
}

export type ExportResult =
  | { status: "ok"; fileName: string; csv: string; count: number }
  | { status: "forbidden" | "not_found" | "empty" };

export async function buildExport(
  input: { actorId: string; workspaceId: string; includeExported: boolean },
  store: ExportStore = supabaseStore(),
): Promise<ExportResult> {
  const workspace = await store.getWorkspace(input.workspaceId);
  if (!workspace) return { status: "not_found" };
  if (!(await store.canExport(input.workspaceId))) return { status: "forbidden" };

  const documents = await store.listApproved(input.workspaceId, input.includeExported);
  if (documents.length === 0) return { status: "empty" };

  const rows: ExportRow[] = documents.map((d) => ({
    documentId: d.id,
    fileName: d.original_name,
    invoice: effectiveInvoice(d.extracted, d.reviewed),
    approvedAt: d.reviewed_at,
    category: d.category,
  }));
  const csv = buildCsv(rows);

  // Se marca antes de entregar: un CSV que no llega se puede repetir con `todos=1`,
  // pero un documento entregado y sin marcar se exportaría dos veces.
  await store.markExported({ actorId: input.actorId, workspaceId: input.workspaceId, ids: documents.map((d) => d.id) });

  return { status: "ok", fileName: csvFileName(workspace.name, new Date()), csv, count: documents.length };
}

class StoreError extends Error {}

function supabaseStore(): ExportStore {
  return {
    async getWorkspace(workspaceId) {
      const supabase = await createClient();
      const { data, error } = await supabase.from("workspaces").select("id, name").eq("id", workspaceId).maybeSingle();
      if (error) throw new StoreError(`workspaces: ${error.code}`);
      return data;
    },
    async canExport(workspaceId) {
      const supabase = await createClient();
      const { data, error } = await supabase.rpc("has_role", { ws: workspaceId, roles: ["owner", "editor"] });
      if (error) throw new StoreError(`has_role: ${error.code}`);
      return data === true;
    },
    async listApproved(workspaceId, includeExported) {
      const supabase = await createClient();
      const query = supabase
        .from("documents")
        .select("id, original_name, extracted, reviewed, reviewed_at, category")
        .eq("workspace_id", workspaceId)
        .eq("status", "aprobado")
        .order("reviewed_at", { ascending: true })
        .limit(5000);
      const { data, error } = await (includeExported ? query : query.is("exported_at", null));
      if (error) throw new StoreError(`documents: ${error.code}`);
      return data ?? [];
    },
    async markExported(a) {
      const { data, error } = await createAdminClient().rpc("mark_exported", {
        p_actor: a.actorId,
        p_workspace: a.workspaceId,
        p_documents: a.ids,
      });
      if (error || data === null) throw new StoreError(`mark_exported: ${error?.code ?? "sin resultado"}`);
      return data;
    },
  };
}
