// © 2026 VIDAL ECOSYSTEM
// Servicio de revisión (spec 005, REQ-B5-03 a 05 y 07). Base simulada con una interfaz propia.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { rejectReview, saveReview, type ReviewStore } from "@/lib/server/review";
import type { Json } from "@/lib/supabase/database.types";

const DOC = "a0000000-0000-4000-8000-000000000001";
const ACTOR = "a0000000-0000-4000-8000-000000000002";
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
  total_amount: sure(1100),
  iban: sure("CH9300762011623852957"),
  lines: sure([]),
  provider: "simulated",
};

type Call = { name: string; args: Record<string, Json | string[] | boolean | number | null> };

function fake(opts: { extracted?: Json | null; context?: { duplicate: boolean; iban_changed: boolean }; result?: string; missing?: boolean } = {}) {
  const calls: Call[] = [];
  const store: ReviewStore = {
    getDocument: async () => (opts.missing ? null : { extracted: opts.extracted === undefined ? draft : opts.extracted, reviewed: null }),
    getContext: async () => opts.context ?? { duplicate: false, iban_changed: false },
    review: async (args) => {
      calls.push({ name: "review", args });
      return opts.result ?? (args.approve ? "approved" : "saved");
    },
    reject: async (args) => {
      calls.push({ name: "reject", args });
      return opts.result ?? "rejected";
    },
  };
  return { store, calls };
}

const approvals: string[] = [];
const deps = (store: ReviewStore, afterApproval: (documentId: string) => void = (id) => approvals.push(id)) => ({
  store,
  today: "2026-11-09",
  minConfidence: 0.8,
  afterApproval,
});
const base = { actorId: ACTOR, documentId: DOC, version: 0, confirmed: [], reason: null };
const rulesOf = (call: Call | undefined) => {
  const validation = call?.args.validation;
  if (typeof validation !== "object" || validation === null || Array.isArray(validation)) return [];
  const rules = validation.rules;
  return Array.isArray(rules) ? rules : [];
};
const failCodes = (call: Call | undefined) =>
  rulesOf(call).flatMap((r) => (typeof r === "object" && r !== null && !Array.isArray(r) && r.status === "fail" ? [r.code] : []));

describe("saveReview", () => {
  it("corrige, recalcula las reglas en el servidor y guarda", async () => {
    const { store, calls } = fake();
    expect(await saveReview({ ...base, form: { total_amount: "1081.00" }, approve: false }, deps(store))).toEqual({ status: "saved" });
    expect(calls[0]?.args.reviewed).toMatchObject({ total_amount: { value: 1081, confidence: 1 } });
    expect(failCodes(calls[0])).toEqual([]);
  });

  it("sin corregir, aprobar con el total mal devuelve los errores sin confirmar", async () => {
    const { store, calls } = fake({ result: "unconfirmed_errors" });
    expect(await saveReview({ ...base, form: {}, approve: true }, deps(store))).toEqual({ status: "unconfirmed_errors", fails: ["total_amount"] });
    expect(failCodes(calls[0])).toEqual(["total_amount"]);
  });

  it("usa el contexto real de duplicados y cambio de IBAN", async () => {
    const { store, calls } = fake({ context: { duplicate: true, iban_changed: false } });
    await saveReview({ ...base, form: { total_amount: "1081" }, approve: false }, deps(store));
    expect(failCodes(calls[0])).toEqual(["duplicate"]);
  });

  it("pasa a la base los errores confirmados y el motivo", async () => {
    const { store, calls } = fake();
    await saveReview({ ...base, form: {}, approve: true, confirmed: ["total_amount"], reason: "diferencia_aceptada" }, deps(store));
    expect(calls[0]?.args).toMatchObject({ confirmed: ["total_amount"], reason: "diferencia_aceptada", approve: true });
  });

  it("confirmar sin motivo no llega a la base", async () => {
    const { store, calls } = fake();
    const result = await saveReview({ ...base, form: {}, approve: true, confirmed: ["total_amount"] }, deps(store));
    expect(result.status).toBe("unconfirmed_errors");
    expect(calls).toEqual([]);
  });

  it("al guardar sin aprobar no se envían confirmaciones ni motivo", async () => {
    const { store, calls } = fake();
    await saveReview({ ...base, form: {}, approve: false, confirmed: ["total_amount"] }, deps(store));
    expect(calls.at(-1)?.args).toMatchObject({ confirmed: [], reason: null, approve: false });
  });

  it("la confirmación de un error ya corregido no cuenta ni exige motivo", async () => {
    const { store, calls } = fake();
    const result = await saveReview(
      { ...base, form: { total_amount: "1081" }, approve: true, confirmed: ["total_amount"] },
      deps(store),
    );
    expect(result.status).toBe("approved");
    expect(calls.at(-1)?.args).toMatchObject({ confirmed: [], reason: null, approve: true });
  });

  it("un campo mal escrito no llega a la base y se indica cuál", async () => {
    const { store, calls } = fake();
    expect(await saveReview({ ...base, form: { iban: "no es un iban!" }, approve: false }, deps(store))).toEqual({ status: "invalid_fields", fields: ["iban"] });
    expect(calls).toHaveLength(0);
  });

  it("sin borrador no hay nada que revisar", async () => {
    const { store } = fake({ extracted: null });
    expect(await saveReview({ ...base, form: {}, approve: true }, deps(store))).toEqual({ status: "no_data" });
  });

  it("documento inaccesible: not_found", async () => {
    const { store } = fake({ missing: true });
    expect(await saveReview({ ...base, form: {}, approve: false }, deps(store))).toEqual({ status: "not_found" });
  });

  it("conflicto de versión llega tal cual", async () => {
    const { store } = fake({ result: "conflict" });
    expect(await saveReview({ ...base, form: {}, approve: false }, deps(store))).toEqual({ status: "conflict" });
  });
});

// B11: el embedding se genera al aprobar y nunca estorba a la aprobación.
describe("embedding tras aprobar", () => {
  it("al aprobar se encola el embedding del documento", async () => {
    const scheduled: string[] = [];
    const { store } = fake();
    expect(await saveReview({ ...base, form: {}, approve: true }, deps(store, (id) => scheduled.push(id)))).toEqual({ status: "approved" });
    expect(scheduled).toEqual([DOC]);
  });

  it("guardar sin aprobar no lo encola", async () => {
    const scheduled: string[] = [];
    const { store } = fake();
    await saveReview({ ...base, form: {}, approve: false }, deps(store, (id) => scheduled.push(id)));
    expect(scheduled).toEqual([]);
  });

  it("un fallo al encolar no convierte una aprobación buena en error", async () => {
    const { store } = fake();
    const result = await saveReview(
      { ...base, form: {}, approve: true },
      deps(store, () => {
        throw new Error("sin contexto de petición");
      }),
    );
    expect(result).toEqual({ status: "approved" });
  });
});

describe("rejectReview", () => {
  it("rechaza con un motivo de la lista", async () => {
    const { store, calls } = fake();
    expect(await rejectReview({ actorId: ACTOR, documentId: DOC, version: 0, reason: "duplicado" }, store)).toEqual({ status: "rejected" });
    expect(calls[0]?.args).toMatchObject({ reason: "duplicado" });
  });
});
