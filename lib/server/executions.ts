// © 2026 VIDAL ECOSYSTEM
// «Reintentar» (spec 005, REQ-B5-09, ADR-0011). La base comprueba rol y estado; solo la llama `service_role`.
import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

export interface RetryStore {
  /** Devuelve el id de la ejecución nueva, `conflict`, `not_found` o `forbidden` (no es propietario). */
  retry(args: { actorId: string; executionId: string }): Promise<string>;
}

export type RetryResult = { status: "queued"; executionId: string } | { status: "conflict" | "not_found" | "forbidden" };

export async function retryExecution(
  input: { actorId: string; executionId: string },
  store: RetryStore = supabaseStore(),
): Promise<RetryResult> {
  const result = await store.retry(input);
  if (result === "conflict" || result === "not_found" || result === "forbidden") return { status: result };
  const id = z.uuid().safeParse(result);
  if (!id.success) throw new Error("retry_execution: respuesta inesperada");
  return { status: "queued", executionId: id.data };
}

function supabaseStore(): RetryStore {
  return {
    async retry(a) {
      const { data, error } = await createAdminClient().rpc("retry_execution", { p_actor: a.actorId, p_execution: a.executionId });
      if (error?.code === "42501") return "forbidden";
      if (error || data === null) throw new Error(`retry_execution: ${error?.code ?? "sin resultado"}`);
      return data;
    },
  };
}
