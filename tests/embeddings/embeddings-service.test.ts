// © 2026 VIDAL ECOSYSTEM
// Servicio de embeddings (B11). Base y Edge Function simuladas con interfaces propias.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  EMBEDDING_DIMENSIONS,
  embedDocument,
  suggestCategory,
  type CategorySuggestion,
  type EmbeddingDeps,
  type EmbeddingStore,
} from "@/lib/server/embeddings";
import type { Json } from "@/lib/supabase/database.types";

const DOC = "c0000000-0000-4000-8000-000000000001";
const ACTOR = "c0000000-0000-4000-8000-000000000002";
const sure = (value: Json) => ({ value, confidence: 0.95 });
const draft: Json = {
  supplier_name: sure("Muster Elektro AG"),
  supplier_vat_id: sure("CHE-109.322.551 MWST"),
  invoice_number: sure("2026-0417"),
  invoice_date: sure("2026-11-02"),
  due_date: sure("2026-12-02"),
  currency: sure("CHF"),
  net_amount: sure(1000),
  vat_rate: sure(8.1),
  vat_amount: sure(81),
  total_amount: sure(1081),
  iban: sure("CH9300762011623852957"),
  lines: sure([{ description: "Installation Schaltschrank", quantity: 1, amount: 1000 }]),
  provider: "simulated",
};

const good = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => i / EMBEDDING_DIMENSIONS);

type Opts = {
  doc?: { extracted: Json | null; reviewed: Json | null } | null;
  embed?: () => Promise<{ model: string; embedding: number[] }>;
  save?: () => Promise<string>;
  suggest?: () => Promise<CategorySuggestion[]>;
};

function fake(opts: Opts = {}) {
  const saved: { documentId: string; content: string; embedding: number[]; model: string }[] = [];
  const asked: { actorId: string; documentId: string; limit: number }[] = [];
  const store: EmbeddingStore = {
    getDocument: async () => (opts.doc === undefined ? { extracted: draft, reviewed: null } : opts.doc),
    save: async (args) => {
      saved.push(args);
      return opts.save ? await opts.save() : "saved";
    },
    suggest: async (args) => {
      asked.push(args);
      return opts.suggest ? await opts.suggest() : [{ category: "Material", score: 1, source: "proveedor" }];
    },
  };
  const deps: EmbeddingDeps = {
    store,
    embedder: { embed: opts.embed ?? (async () => ({ model: "gte-small", embedding: good })) },
  };
  return { deps, saved, asked };
}

describe("embedDocument", () => {
  it("construye el texto, llama a la función y guarda el vector", async () => {
    const f = fake();
    expect(await embedDocument(DOC, f.deps)).toEqual({ status: "saved", model: "gte-small" });
    expect(f.saved).toHaveLength(1);
    expect(f.saved[0]?.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(f.saved[0]?.content).toContain("Muster Elektro AG");
    expect(f.saved[0]?.content).not.toContain("CH9300762011623852957");
  });

  it("fallo de red: se registra el código y se sigue, sin guardar", async () => {
    const f = fake({
      embed: () => Promise.reject(new Error("fetch failed")),
    });
    expect(await embedDocument(DOC, f.deps)).toEqual({ status: "skipped", code: "embed_failed" });
    expect(f.saved).toEqual([]);
  });

  it("tiempo agotado: igual que un fallo de red", async () => {
    const f = fake({
      embed: () => Promise.reject(Object.assign(new Error("The operation was aborted"), { name: "TimeoutError" })),
    });
    expect(await embedDocument(DOC, f.deps)).toEqual({ status: "skipped", code: "embed_failed" });
    expect(f.saved).toEqual([]);
  });

  it("dimensiones equivocadas: no guarda nada", async () => {
    const f = fake({ embed: async () => ({ model: "gte-small", embedding: good.slice(0, 10) }) });
    expect(await embedDocument(DOC, f.deps)).toEqual({ status: "skipped", code: "bad_dimensions" });
    expect(f.saved).toEqual([]);
  });

  it("documento sin datos válidos: no llama a la función", async () => {
    let calls = 0;
    const f = fake({
      doc: { extracted: null, reviewed: null },
      embed: async () => {
        calls += 1;
        return { model: "gte-small", embedding: good };
      },
    });
    expect(await embedDocument(DOC, f.deps)).toEqual({ status: "skipped", code: "no_data" });
    expect(calls).toBe(0);
  });

  it("documento inexistente o base caída: no lanza", async () => {
    expect(await embedDocument(DOC, fake({ doc: null }).deps)).toEqual({ status: "skipped", code: "not_found" });
    const broken = fake();
    broken.deps.store.getDocument = () => Promise.reject(new Error("PGRST"));
    expect(await embedDocument(DOC, broken.deps)).toEqual({ status: "skipped", code: "not_found" });
  });

  it("si guardar falla, tampoco lanza", async () => {
    const f = fake({ save: () => Promise.reject(new Error("save_embedding: 42501")) });
    expect(await embedDocument(DOC, f.deps)).toEqual({ status: "skipped", code: "save_failed" });
  });
});

describe("suggestCategory", () => {
  it("devuelve las propuestas de la base con el actor y el límite", async () => {
    const f = fake();
    expect(await suggestCategory(ACTOR, DOC, { store: f.deps.store })).toEqual([{ category: "Material", score: 1, source: "proveedor" }]);
    expect(f.asked[0]).toEqual({ actorId: ACTOR, documentId: DOC, limit: 3 });
  });

  it("si la base falla, sin propuestas y sin lanzar", async () => {
    const f = fake({ suggest: () => Promise.reject(new Error("42501")) });
    expect(await suggestCategory(ACTOR, DOC, { store: f.deps.store })).toEqual([]);
  });
});
