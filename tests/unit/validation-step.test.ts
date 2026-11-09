// © 2026 VIDAL ECOSYSTEM
// Paso validate (spec 004, REQ-B4-02, 03 y 07). Base simulada con una interfaz propia.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { runValidation, type ValidationDeps, type ValidationStore } from "@/lib/server/validation";
import type { Json } from "@/lib/supabase/database.types";

const EXECUTION = "60000000-0000-4000-8000-000000000001";
const sure = (value: Json) => ({ value, confidence: 0.95 });
const clean: { [key: string]: Json } = {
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
  lines: sure([{ description: "Instalación", quantity: 1, amount: 1000 }]),
  provider: "simulated",
  model: "simulated-v1",
  schema_version: 1,
  doubtful: [],
};

type State = { draft: Json | null | undefined; context: { duplicate: boolean; iban_changed: boolean } | null; saved: string };

function fake(state: State) {
  const saves: { executionId: string; attempt: number; validation: Json }[] = [];
  const store: ValidationStore = {
    getDraft: async () => (state.draft === undefined ? undefined : { extracted: state.draft }),
    getContext: async () => state.context,
    saveValidation: async (input) => {
      saves.push(input);
      return state.saved;
    },
  };
  const deps: ValidationDeps = { store, today: "2026-11-09", minConfidence: 0.8 };
  return { deps, saves };
}
const base = (): State => ({ draft: clean, context: { duplicate: false, iban_changed: false }, saved: "finished" });
const input = { executionId: EXECUTION, attempt: 1 };
const savedShape = z.object({
  auto_approvable: z.boolean(),
  rules: z.array(z.object({ code: z.string(), status: z.string() })).optional(),
  skipped: z.string().optional(),
  schema_version: z.number(),
});
const rules = (validation: Json | undefined) => {
  const parsed = savedShape.parse(validation);
  return { ...parsed, rules: parsed.rules ?? [] };
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("validate", () => {
  it("aplica las reglas al borrador y guarda el resultado", async () => {
    const { deps, saves } = fake(base());
    expect(await runValidation(input, deps)).toEqual({ status: "finished" });
    const saved = rules(saves[0]?.validation);
    expect(saved.auto_approvable).toBe(true);
    expect(saved.rules).toHaveLength(11);
    expect(saves[0]).toMatchObject({ executionId: EXECUTION, attempt: 1 });
  });

  it("usa el contexto de duplicados y cambio de IBAN", async () => {
    const { deps, saves } = fake({ ...base(), context: { duplicate: true, iban_changed: true } });
    await runValidation(input, deps);
    const saved = rules(saves[0]?.validation);
    expect(saved.auto_approvable).toBe(false);
    expect(saved.rules.filter((r) => r.status === "fail").map((r) => r.code)).toEqual(["duplicate", "iban_changed"]);
  });

  it("sin borrador guarda skipped y sigue a revisión (REQ-B4-03)", async () => {
    const { deps, saves } = fake({ ...base(), draft: null });
    expect(await runValidation(input, deps)).toEqual({ status: "finished" });
    expect(saves[0]?.validation).toEqual({ schema_version: 1, skipped: "no_data", auto_approvable: false });
  });

  it("borrador corrupto: no guarda y da error para que n8n reintente", async () => {
    const { deps, saves } = fake({ ...base(), draft: { ...clean, total_amount: sure("mucho") } });
    expect(await runValidation(input, deps)).toEqual({ status: "error" });
    expect(saves).toHaveLength(0);
  });

  it("ejecución desconocida: stale sin guardar", async () => {
    const { deps, saves } = fake({ ...base(), draft: undefined });
    expect(await runValidation(input, deps)).toEqual({ status: "stale" });
    expect(saves).toHaveLength(0);
  });

  it.each([
    ["finished", "finished"],
    ["duplicate", "duplicate"],
    ["stale", "stale"],
    ["missing_extract", "stale"],
  ])("la base responde %s → %s", async (saved, expected) => {
    const { deps } = fake({ ...base(), saved });
    expect(await runValidation(input, deps)).toEqual({ status: expected });
  });

  it("el resultado guardado no contiene valores del documento", async () => {
    const { deps, saves } = fake({ ...base(), context: { duplicate: true, iban_changed: true } });
    await runValidation(input, deps);
    const text = JSON.stringify(saves[0]?.validation);
    for (const value of ["CH9300762011623852957", "Muster", "2026-0417", "CHE-109"]) expect(text).not.toContain(value);
  });
});
