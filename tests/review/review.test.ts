// © 2026 VIDAL ECOSYSTEM
// Correcciones, recálculo de reglas y mensajes claros (spec 005, REQ-B5-02 y 03; ADR-0011).
import { describe, expect, it } from "vitest";
import { applyCorrections, EDITABLE_FIELDS, effectiveInvoice, isSimulated, parseCorrections } from "@/lib/review/corrections";
import { ruleMessage, type RuleMessageLookup } from "@/lib/review/messages";
import { RULE_CODES, validateInvoice } from "@/lib/validation/rules";
import es from "@/messages/es.json";

const sure = <T>(value: T) => ({ value, confidence: 0.95 });
const draft = {
  supplier_name: sure("Muster Elektro AG"),
  supplier_vat_id: sure("CHE-109.322.551 MWST"),
  invoice_number: sure("2026-0417"),
  invoice_date: sure("2026-11-02"),
  due_date: { value: "2026-12-02", confidence: 0.6 },
  currency: sure("CHF"),
  net_amount: sure(1000),
  vat_rate: sure(8.1),
  vat_amount: sure(81),
  total_amount: sure(1100),
  iban: sure("CH9300762011623852957"),
  lines: sure([{ description: "Instalación", quantity: 1, amount: 1000 }]),
  provider: "simulated",
  model: "simulated-v1",
  schema_version: 1,
  doubtful: ["due_date"],
};
const context = { duplicate: false, ibanChanged: false, today: "2026-11-09", minConfidence: 0.8 };

describe("effectiveInvoice", () => {
  it("usa el borrador si no hay revisión y quita los metadatos", () => {
    const data = effectiveInvoice(draft, null);
    expect(data?.total_amount.value).toBe(1100);
    expect(data && "provider" in data).toBe(false);
  });

  it("la revisión tiene prioridad sobre el borrador", () => {
    const data = effectiveInvoice(draft, { ...draft, total_amount: { value: 1081, confidence: 1 } });
    expect(data?.total_amount.value).toBe(1081);
  });

  it("devuelve null si no hay borrador válido", () => {
    expect(effectiveInvoice(null, null)).toBeNull();
    expect(effectiveInvoice({ basura: 1 }, null)).toBeNull();
  });

  it("detecta los datos simulados", () => {
    expect(isSimulated(draft)).toBe(true);
    expect(isSimulated({ ...draft, provider: "openai" })).toBe(false);
  });
});

describe("parseCorrections", () => {
  it("acepta importes con formato suizo y coma decimal", () => {
    const parsed = parseCorrections({ total_amount: "1'081.00", net_amount: "1000,50" });
    expect(parsed).toEqual({ ok: true, values: { total_amount: 1081, net_amount: 1000.5 } });
  });

  it("vacío significa desconocido (null)", () => {
    expect(parseCorrections({ iban: "" })).toEqual({ ok: true, values: { iban: null } });
  });

  it("normaliza el IBAN quitando espacios", () => {
    expect(parseCorrections({ iban: "ch93 0076 2011 6238 5295 7" })).toEqual({ ok: true, values: { iban: "CH9300762011623852957" } });
  });

  it.each([
    ["total_amount", "mucho"],
    ["vat_rate", "7.7"],
    ["currency", "USD"],
    ["invoice_date", "06.11.2026"],
    ["supplier_vat_id", "CHE123"],
  ])("rechaza %s = %s indicando el campo", (field, value) => {
    expect(parseCorrections({ [field]: value })).toEqual({ ok: false, fields: [field] });
  });

  it("ignora campos no editables como las líneas o los metadatos", () => {
    expect(parseCorrections({ lines: "x", provider: "openai" })).toEqual({ ok: true, values: {} });
    expect(EDITABLE_FIELDS).not.toContain("lines");
  });
});

describe("applyCorrections y recálculo", () => {
  it("un campo corregido pasa a confianza 1 y las reglas se recalculan", () => {
    const base = effectiveInvoice(draft, null);
    if (!base) throw new Error("sin base");
    expect(validateInvoice(base, context).rules.find((r) => r.code === "total_amount")?.status).toBe("fail");
    const fixed = applyCorrections(base, { total_amount: 1081, due_date: "2026-12-02" });
    expect(fixed.total_amount).toEqual({ value: 1081, confidence: 1 });
    expect(fixed.due_date.confidence).toBe(1);
    const result = validateInvoice(fixed, context);
    expect(result.auto_approvable).toBe(true);
  });

  it("los campos no corregidos conservan su confianza", () => {
    const base = effectiveInvoice(draft, null);
    if (!base) throw new Error("sin base");
    expect(applyCorrections(base, { total_amount: 1081 }).iban.confidence).toBe(0.95);
  });
});

describe("mensajes claros", () => {
  // Desde B7 el texto vive en `messages/<idioma>.json`; aquí se prueba el enlace regla → mensaje
  // contra el catálogo español, que es el que tenía estos mensajes antes.
  const lookup: RuleMessageLookup = (code, status) => es.reglas[code][status];

  it("cada regla tiene mensaje para aviso y error, sin datos del documento", () => {
    for (const code of RULE_CODES) {
      for (const status of ["warn", "fail"] as const) {
        const text = ruleMessage({ code, status, field: null }, lookup);
        expect(text.length).toBeGreaterThan(10);
      }
    }
  });

  it("el cambio de IBAN pide confirmarlo con el proveedor (S7)", () => {
    expect(ruleMessage({ code: "iban_changed", status: "fail", field: "iban" }, lookup)).toContain(
      "Confírmalo con el proveedor",
    );
  });

  it("una regla en ok no genera mensaje", () => {
    expect(ruleMessage({ code: "duplicate", status: "ok", field: null }, lookup)).toBe("");
  });
});
