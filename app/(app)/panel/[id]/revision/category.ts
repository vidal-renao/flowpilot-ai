// © 2026 VIDAL ECOSYSTEM
// Categoría contable del documento (B11, ADR-0012 decisión 4).
// La sugerencia solo propone: el dato final lo escribe la persona (constitución §4.1).
// Se guarda con `flowpilot.set_category`, que vuelve a comprobar rol y estado en la base,
// y solo cuando el valor cambia: así una revisión que no toca la categoría no deja auditoría.
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Igual que el `check` de `flowpilot.documents.category`. */
export const CATEGORY_MAX_LENGTH = 60;

export type CategoryResult = { status: "unchanged" | "saved" | "conflict" | "not_found" | "too_long" };

export interface CategoryStore {
  /** Con la sesión del usuario: `null` si el documento no existe o no es suyo (RLS). */
  current(documentId: string): Promise<{ category: string | null } | null>;
  /** `set_category` solo está concedida a `service_role`. Devuelve `saved` | `conflict` | `not_found`. */
  set(args: { actorId: string; documentId: string; category: string | null }): Promise<string>;
}

/** Normaliza como la base: fuera los espacios de los extremos y el vacío es «sin categoría». */
export function normalizeCategory(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  return text === "" ? null : text;
}

export async function applyCategory(
  input: { actorId: string; documentId: string; category: string | null },
  store: CategoryStore = supabaseStore(),
): Promise<CategoryResult> {
  const category = normalizeCategory(input.category);
  if (category !== null && category.length > CATEGORY_MAX_LENGTH) return { status: "too_long" };

  const document = await store.current(input.documentId);
  if (!document) return { status: "not_found" };
  if (normalizeCategory(document.category) === category) return { status: "unchanged" };

  const result = await store.set({ actorId: input.actorId, documentId: input.documentId, category });
  if (result === "saved" || result === "conflict" || result === "not_found") return { status: result };
  throw new Error("Respuesta inesperada de set_category");
}

class StoreError extends Error {}

function supabaseStore(): CategoryStore {
  return {
    async current(documentId) {
      const supabase = await createClient();
      const { data, error } = await supabase.from("documents").select("category").eq("id", documentId).maybeSingle();
      if (error) throw new StoreError(`documents: ${error.code}`);
      return data;
    },
    async set(args) {
      const { data, error } = await createAdminClient().rpc("set_category", {
        p_actor: args.actorId,
        p_document: args.documentId,
        p_category: args.category,
      });
      if (error || data === null) throw new StoreError(`set_category: ${error?.code ?? "sin resultado"}`);
      return data;
    },
  };
}
