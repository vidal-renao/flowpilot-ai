// © 2026 VIDAL ECOSYSTEM
// Reglas de validación suiza y aprobación automática (spec 004, REQ-B4-01, 04 y 06; ADR-0010).
import { describe, expect, it } from "vitest";
import type { InvoiceExtraction } from "@/lib/ai/schema";
import { RULE_CODES, validateInvoice, type RuleContext } from "@/lib/validation/rules";
import { validationResult } from "@/lib/validation/schema";

const sure = <T>(value: T) => ({ value, confidence: 0.95 });

const clean: InvoiceExtraction = {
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
};
const context: RuleContext = { duplicate: false, ibanChanged: false, today: "2026-11-09", minConfidence: 0.8 };

const run = (change: Partial<InvoiceExtraction> = {}, ctx: Partial<RuleContext> = {}) =>
  validateInvoice({ ...clean, ...change }, { ...context, ...ctx });
const status = (result: ReturnType<typeof run>, code: string) => result.rules.find((r) => r.code === code)?.status;

describe("factura correcta", () => {
  it("todas las reglas en ok y aprobable automáticamente", () => {
    const result = run();
    expect(result.rules.map((r) => r.code)).toEqual([...RULE_CODES]);
    expect(result.rules.every((r) => r.status === "ok")).toBe(true);
    expect(result.auto_approvable).toBe(true);
  });

  it("el resultado cumple su esquema", () => {
    expect(validationResult.safeParse(run()).success).toBe(true);
  });
});

describe.each([
  ["required_fields", { invoice_number: { value: null, confidence: 0.9 } }, {}, "fail", "invoice_number"],
  ["vat_rate", { vat_rate: { value: null, confidence: 0.9 } }, {}, "fail", "vat_rate"],
  ["vat_amount", { vat_amount: sure(90) }, {}, "fail", "vat_amount"],
  ["total_amount", { total_amount: sure(1100) }, {}, "fail", "total_amount"],
  ["iban_checksum", { iban: sure("CH9300762011623852958") }, {}, "fail", "iban"],
  ["iban_checksum", { iban: { value: null, confidence: 0.9 } }, {}, "warn", "iban"],
  ["iban_qr", { iban: sure("CH4431999123000889012") }, {}, "warn", "iban"],
  ["uid_checksum", { supplier_vat_id: sure("CHE-123.456.789 MWST") }, {}, "fail", "supplier_vat_id"],
  ["uid_checksum", { supplier_vat_id: { value: null, confidence: 0.9 } }, {}, "warn", "supplier_vat_id"],
  ["dates", { invoice_date: sure("2026-12-01") }, {}, "warn", "invoice_date"],
  ["dates", { due_date: sure("2026-10-01") }, {}, "warn", "due_date"],
  ["duplicate", {}, { duplicate: true }, "fail", null],
  ["iban_changed", {}, { ibanChanged: true }, "fail", "iban"],
  ["low_confidence", { due_date: { value: "2026-12-02", confidence: 0.6 } }, {}, "warn", "due_date"],
] as const)("%s", (code, change, ctx, expected, field) => {
  it(`da ${expected} y no es aprobable`, () => {
    const result = run(change, ctx);
    expect(status(result, code)).toBe(expected);
    expect(result.rules.find((r) => r.code === code && r.status === expected)?.field ?? null).toBe(field);
    expect(result.auto_approvable).toBe(false);
  });
});

describe("casos límite", () => {
  it("IVA dentro de la tolerancia de 0,05 sigue en ok", () => {
    expect(status(run({ vat_amount: sure(81.05), total_amount: sure(1081.05) }), "vat_amount")).toBe("ok");
  });

  it("tipo 0 con IVA 0 está bien", () => {
    const result = run({ vat_rate: sure(0), vat_amount: sure(0), total_amount: sure(1000) });
    expect(status(result, "vat_amount")).toBe("ok");
    expect(status(result, "total_amount")).toBe("ok");
  });

  it("vencimiento igual a la fecha de factura es válido", () => {
    expect(status(run({ due_date: sure("2026-11-02") }), "dates")).toBe("ok");
  });

  it("sin importes no se puede comprobar el IVA: fail", () => {
    expect(status(run({ net_amount: { value: null, confidence: 0.2 } }), "vat_amount")).toBe("fail");
  });
});

describe("REQ-B4-06", () => {
  it("el resultado no contiene valores del documento", () => {
    const text = JSON.stringify(run({ iban: sure("CH9300762011623852958") }, { duplicate: true, ibanChanged: true }));
    for (const value of ["CH9300762011623852958", "Muster", "2026-0417", "1081", "CHE-109"]) expect(text).not.toContain(value);
  });

  it("el esquema rechaza campos o códigos desconocidos", () => {
    const result = run();
    expect(validationResult.safeParse({ ...result, iban: "CH93" }).success).toBe(false);
    expect(validationResult.safeParse({ ...result, rules: [{ code: "otra", status: "ok", field: null }] }).success).toBe(false);
  });
});

describe("REQ-B4-08: el simulado pasa las reglas", () => {
  it("solo queda el aviso de confianza baja intencionado en due_date", async () => {
    const { simulatedProvider } = await import("@/lib/ai/providers/simulated");
    const { invoiceExtraction } = await import("@/lib/ai/schema");
    const raw = (await simulatedProvider.extractInvoice(new TextEncoder().encode("%PDF-1.7\nx"), { locale: "de" })).raw;
    const result = validateInvoice(invoiceExtraction.parse(raw), context);
    expect(result.rules.filter((r) => r.status !== "ok")).toEqual([{ code: "low_confidence", status: "warn", field: "due_date" }]);
  });
});
