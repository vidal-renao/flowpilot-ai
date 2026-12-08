// © 2026 VIDAL ECOSYSTEM
// Evaluador por campo (spec 006, FP-Q06). Escrito antes del código (TDD).
import { describe, expect, it } from "vitest";
import type { InvoiceExtraction } from "@/lib/ai/schema";
import { DANGEROUS_CONFIDENCE, evaluateCase, summarize, type ExpectedInvoice } from "./evaluate";

const f = <T>(value: T | null, confidence = 0.95) => ({ value, confidence });

const expected: ExpectedInvoice = {
  supplier_name: "Muster AG",
  supplier_vat_id: "CHE-123.456.789 MWST",
  invoice_number: "R-1",
  invoice_date: "2026-11-06",
  due_date: null,
  currency: "CHF",
  net_amount: 100,
  vat_rate: 8.1,
  vat_amount: 8.1,
  total_amount: 108.1,
  iban: null,
  lines: [{ description: "Beratung", quantity: 2, amount: 100 }],
};

const extracted = (over: Partial<InvoiceExtraction> = {}): InvoiceExtraction => ({
  supplier_name: f("Muster AG", 0.6),
  supplier_vat_id: f("CHE-123.456.789 MWST", 0.9),
  invoice_number: f("R-1"),
  invoice_date: f("2026-11-06"),
  due_date: f<string>(null, 0),
  currency: f<"CHF" | "EUR">("CHF"),
  net_amount: f(100),
  vat_rate: f<8.1 | 2.6 | 3.8 | 0>(8.1),
  vat_amount: f(8.1),
  total_amount: f(108.1),
  iban: f<string>(null, 0),
  lines: f([{ description: "Beratung", quantity: 2, amount: 100 }], 0.6),
  ...over,
});

describe("evaluateCase", () => {
  it("todo correcto: nada falla y los campos vacíos esperados cuentan como aciertos", () => {
    const result = evaluateCase(expected, extracted());
    expect(Object.values(result).every((r) => r.outcome === "correct" || r.outcome === "absent_ok")).toBe(true);
    expect(result.due_date.outcome).toBe("absent_ok");
    expect(result.supplier_name.outcome).toBe("correct");
  });

  it("valor esperado que no se encontró: missing", () => {
    const result = evaluateCase(expected, extracted({ invoice_number: f<string>(null, 0) }));
    expect(result.invoice_number.outcome).toBe("missing");
  });

  it("valor distinto del esperado: wrong, y peligroso si la confianza es alta", () => {
    const result = evaluateCase(expected, extracted({ total_amount: f(180.1, 0.95) }));
    expect(result.total_amount.outcome).toBe("wrong");
    expect(result.total_amount.dangerous).toBe(true);
    const low = evaluateCase(expected, extracted({ total_amount: f(180.1, 0.6) }));
    expect(low.total_amount.outcome).toBe("wrong");
    expect(low.total_amount.dangerous).toBe(false);
  });

  it("valor inventado donde no había nada: invented", () => {
    const result = evaluateCase(expected, extracted({ iban: f("CH9300762011623852957", 0.9) }));
    expect(result.iban.outcome).toBe("invented");
    expect(result.iban.dangerous).toBe(true);
  });

  it("líneas: se comparan completas, en orden", () => {
    const wrongLines = evaluateCase(
      expected,
      extracted({ lines: f([{ description: "Beratung", quantity: null, amount: 100 }], 0.6) }),
    );
    expect(wrongLines.lines.outcome).toBe("wrong");
  });

  it("el umbral de peligro es 0,9", () => {
    expect(DANGEROUS_CONFIDENCE).toBe(0.9);
  });
});

describe("summarize", () => {
  it("agrega por campo: aciertos, cobertura y falsos valores", () => {
    const good = evaluateCase(expected, extracted());
    const bad = evaluateCase(expected, extracted({ invoice_number: f<string>(null, 0), total_amount: f(1, 0.95) }));
    const summary = summarize([good, bad]);

    expect(summary.invoice_number).toMatchObject({ expectedPresent: 2, correct: 1, missing: 1, wrong: 0, coverage: 0.5 });
    expect(summary.total_amount).toMatchObject({ correct: 1, wrong: 1, dangerous: 1 });
    // due_date esperado null en ambos casos: no entra en la cobertura (no hay nada que cubrir).
    expect(summary.due_date).toMatchObject({ expectedPresent: 0, coverage: null, invented: 0 });
  });
});
