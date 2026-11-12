// © 2026 VIDAL ECOSYSTEM
// Embeddings y sugerencia de categoría (B11, ADR-0012 decisión 4).
// A prueba de fallos: que no haya embedding nunca impide revisar, aprobar ni exportar.
// Se registran ids y códigos, nunca el texto de la factura ni el vector (constitución §5.4).
import "server-only";
import { z } from "zod";
import { buildEmbeddingText } from "@/lib/embeddings/text";
import { getServerEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

export const EMBEDDING_DIMENSIONS = 384;
export const EMBEDDING_TIMEOUT_MS = 10_000;
const SUGGESTION_LIMIT = 3;

export type CategorySuggestion = { category: string; score: number; source: "proveedor" | "similitud" };

export type EmbedResult =
  | { status: "saved"; model: string }
  | { status: "skipped"; code: "no_data" | "not_found" | "embed_failed" | "bad_dimensions" | "save_failed" };

/** Respuesta de la Edge Function `flowpilot-embed`, validada en el borde (constitución §2.2). */
const embedResponse = z.object({
  model: z.string().min(1),
  dimensions: z.number().int().positive(),
  embedding: z.array(z.number().finite()),
});

export interface Embedder {
  /** Lanza si la función falla, agota el tiempo o responde algo que no encaja. */
  embed(text: string): Promise<{ model: string; embedding: number[] }>;
}

export interface EmbeddingStore {
  getDocument(documentId: string): Promise<{ extracted: Json | null; reviewed: Json | null } | null>;
  save(args: { documentId: string; content: string; embedding: number[]; model: string }): Promise<string>;
  suggest(args: { actorId: string; documentId: string; limit: number }): Promise<CategorySuggestion[]>;
}

export type EmbeddingDeps = { store: EmbeddingStore; embedder: Embedder };

/** Genera y guarda el vector de un documento. Nunca lanza: devuelve el motivo si no se pudo. */
export async function embedDocument(documentId: string, deps: EmbeddingDeps = defaultDeps()): Promise<EmbedResult> {
  let content: string;
  try {
    const doc = await deps.store.getDocument(documentId);
    if (!doc) return skip(documentId, "not_found");
    const text = buildEmbeddingText(doc.extracted, doc.reviewed);
    if (text === null) return skip(documentId, "no_data");
    content = text;
  } catch {
    return skip(documentId, "not_found");
  }

  let model: string;
  let embedding: number[];
  try {
    const result = await deps.embedder.embed(content);
    model = result.model;
    embedding = result.embedding;
  } catch {
    return skip(documentId, "embed_failed");
  }
  if (embedding.length !== EMBEDDING_DIMENSIONS) return skip(documentId, "bad_dimensions");

  try {
    const result = await deps.store.save({ documentId, content, embedding, model });
    if (result !== "saved") return skip(documentId, "not_found");
  } catch {
    return skip(documentId, "save_failed");
  }
  return { status: "saved", model };
}

/** Propuestas de categoría para la bandeja de revisión. Nunca lanza: sin propuestas si algo falla. */
export async function suggestCategory(
  actorId: string,
  documentId: string,
  deps: Pick<EmbeddingDeps, "store"> = { store: supabaseStore() },
  limit = SUGGESTION_LIMIT,
): Promise<CategorySuggestion[]> {
  try {
    return await deps.store.suggest({ actorId, documentId, limit });
  } catch {
    console.error("[embeddings] sin sugerencias", { documentId, code: "suggest_failed" });
    return [];
  }
}

function skip(documentId: string, code: Extract<EmbedResult, { status: "skipped" }>["code"]): EmbedResult {
  console.error("[embeddings] sin vector", { documentId, code });
  return { status: "skipped", code };
}

function defaultDeps(): EmbeddingDeps {
  return { store: supabaseStore(), embedder: edgeEmbedder() };
}

class EmbedderError extends Error {}
class StoreError extends Error {}

/** `flowpilot-embed` corre dentro de Supabase: sin proveedor externo, sin coste por llamada. */
export function edgeEmbedder(): Embedder {
  return {
    async embed(text) {
      const env = getServerEnv();
      const base = env.SUPABASE_EDGE_URL ?? `${env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1`;
      const res = await fetch(`${base.replace(/\/$/, "")}/flowpilot-embed`, {
        method: "POST",
        headers: { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ input: text }),
        signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
      });
      if (!res.ok) throw new EmbedderError(`flowpilot-embed: ${res.status}`);
      const parsed = embedResponse.safeParse(await res.json());
      if (!parsed.success) throw new EmbedderError("flowpilot-embed: respuesta fuera de esquema");
      return { model: parsed.data.model, embedding: parsed.data.embedding };
    },
  };
}

function supabaseStore(): EmbeddingStore {
  return {
    // Con `service_role` y por id: esto corre después de aprobar, fuera de la sesión del usuario.
    async getDocument(documentId) {
      const { data, error } = await createAdminClient()
        .from("documents")
        .select("extracted, reviewed")
        .eq("id", documentId)
        .maybeSingle();
      if (error) throw new StoreError(`documents: ${error.code}`);
      return data;
    },
    async save(a) {
      const { data, error } = await createAdminClient().rpc("save_embedding", {
        p_document: a.documentId,
        p_content: a.content,
        p_embedding: a.embedding,
        p_model: a.model,
      });
      if (error || data === null) throw new StoreError(`save_embedding: ${error?.code ?? "sin resultado"}`);
      return data;
    },
    async suggest(a) {
      const { data, error } = await createAdminClient().rpc("suggest_category", {
        p_actor: a.actorId,
        p_document: a.documentId,
        p_limit: a.limit,
      });
      if (error) throw new StoreError(`suggest_category: ${error.code}`);
      return (data ?? []).map((row) => ({ category: row.category, score: Number(row.score), source: row.source }));
    },
  };
}
