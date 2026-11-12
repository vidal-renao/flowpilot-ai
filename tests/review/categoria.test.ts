// © 2026 VIDAL ECOSYSTEM
// Categoría contable (B11, ADR-0012 decisión 4). La propuesta no escribe: escribe la persona.
// Base simulada con la interfaz propia de `applyCategory`.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  applyCategory,
  CATEGORY_MAX_LENGTH,
  normalizeCategory,
  type CategoryStore,
} from "@/app/(app)/panel/[id]/revision/category";

const DOC = "d0000000-0000-4000-8000-000000000001";
const ACTOR = "d0000000-0000-4000-8000-000000000002";

type Opts = { current?: { category: string | null } | null; result?: string };

function fake(opts: Opts = {}) {
  const sets: { actorId: string; documentId: string; category: string | null }[] = [];
  const store: CategoryStore = {
    current: async () => (opts.current === undefined ? { category: null } : opts.current),
    set: async (args) => {
      sets.push(args);
      return opts.result ?? "saved";
    },
  };
  return { store, sets };
}

const run = (category: string | null, opts: Opts = {}) => {
  const f = fake(opts);
  return applyCategory({ actorId: ACTOR, documentId: DOC, category }, f.store).then((result) => ({ ...f, result }));
};

describe("normalizeCategory", () => {
  it("quita los espacios de los extremos y trata el vacío como sin categoría", () => {
    expect(normalizeCategory("  Material  ")).toBe("Material");
    expect(normalizeCategory("   ")).toBeNull();
    expect(normalizeCategory("")).toBeNull();
    expect(normalizeCategory(null)).toBeNull();
    expect(normalizeCategory(undefined)).toBeNull();
  });
});

describe("applyCategory", () => {
  it("guarda la categoría nueva ya normalizada", async () => {
    const { result, sets } = await run("  Material  ");
    expect(result.status).toBe("saved");
    expect(sets).toEqual([{ actorId: ACTOR, documentId: DOC, category: "Material" }]);
  });

  it("no llama a set_category cuando la categoría no cambia", async () => {
    const { result, sets } = await run("Material", { current: { category: "Material" } });
    expect(result.status).toBe("unchanged");
    expect(sets).toEqual([]);
  });

  it("tampoco la llama cuando solo cambian los espacios", async () => {
    const { sets } = await run(" Material ", { current: { category: "Material" } });
    expect(sets).toEqual([]);
  });

  it("no la llama cuando sigue sin categoría", async () => {
    const { result, sets } = await run("", { current: { category: null } });
    expect(result.status).toBe("unchanged");
    expect(sets).toEqual([]);
  });

  it("vaciar el campo borra la categoría guardada", async () => {
    const { result, sets } = await run("   ", { current: { category: "Material" } });
    expect(result.status).toBe("saved");
    expect(sets).toEqual([{ actorId: ACTOR, documentId: DOC, category: null }]);
  });

  it("un documento que no se ve no existe y no se escribe", async () => {
    const { result, sets } = await run("Material", { current: null });
    expect(result.status).toBe("not_found");
    expect(sets).toEqual([]);
  });

  it("devuelve el conflicto de la base tal cual", async () => {
    expect((await run("Material", { result: "conflict" })).result.status).toBe("conflict");
  });

  it("devuelve not_found si la base ya no encuentra el documento", async () => {
    expect((await run("Material", { result: "not_found" })).result.status).toBe("not_found");
  });

  it("rechaza en el servidor lo que pase del límite de la base, sin escribir", async () => {
    const { result, sets } = await run("x".repeat(CATEGORY_MAX_LENGTH + 1));
    expect(result.status).toBe("too_long");
    expect(sets).toEqual([]);
  });

  it("acepta el largo máximo exacto", async () => {
    expect((await run("x".repeat(CATEGORY_MAX_LENGTH))).result.status).toBe("saved");
  });

  it("una respuesta desconocida de la base no se interpreta", async () => {
    await expect(run("Material", { result: "lo_que_sea" })).rejects.toThrow(/set_category/);
  });
});
