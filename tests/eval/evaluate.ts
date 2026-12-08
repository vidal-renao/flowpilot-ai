// © 2026 VIDAL ECOSYSTEM
// Evaluador de extracción por campo (spec 006, FP-Q06). Puro y determinista: compara lo extraído con
// la verdad conocida de un caso sintético. No mide «precisión comercial»: mide regresiones.
import type { InvoiceExtraction, InvoiceField } from "@/lib/ai/schema";

/** Con esta confianza o más, un valor equivocado es peligroso: nadie lo revisaría con atención. */
export const DANGEROUS_CONFIDENCE = 0.9;

export const EVAL_FIELDS = [
  "supplier_name",
  "supplier_vat_id",
  "invoice_number",
  "invoice_date",
  "due_date",
  "currency",
  "net_amount",
  "vat_rate",
  "vat_amount",
  "total_amount",
  "iban",
  "lines",
] as const satisfies readonly InvoiceField[];

/** Verdad del caso: `null` significa «este dato no figura en el documento». */
export type ExpectedInvoice = { [K in InvoiceField]: InvoiceExtraction[K]["value"] };

export type Outcome =
  | "correct" // esperado y leído igual
  | "absent_ok" // no figuraba y no se inventó nada
  | "missing" // figuraba y no se encontró
  | "wrong" // figuraba y se leyó otro valor
  | "invented"; // no figuraba y se devolvió un valor

export type FieldResult = { outcome: Outcome; confidence: number; dangerous: boolean };
export type CaseResult = Record<InvoiceField, FieldResult>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function evaluateCase(expected: ExpectedInvoice, got: InvoiceExtraction): CaseResult {
  const entries = EVAL_FIELDS.map((key) => {
    const want = expected[key];
    const read = got[key];
    let outcome: Outcome;
    if (want === null) outcome = read.value === null ? "absent_ok" : "invented";
    else if (read.value === null) outcome = "missing";
    else outcome = same(want, read.value) ? "correct" : "wrong";

    const dangerous = (outcome === "wrong" || outcome === "invented") && read.confidence >= DANGEROUS_CONFIDENCE;
    return [key, { outcome, confidence: read.confidence, dangerous }] as const;
  });
  return Object.fromEntries(entries) as CaseResult;
}

export type FieldSummary = {
  expectedPresent: number;
  correct: number;
  missing: number;
  wrong: number;
  invented: number;
  dangerous: number;
  /** correct / expectedPresent; null si ningún caso esperaba este campo. */
  coverage: number | null;
};

export function summarize(results: readonly CaseResult[]): Record<InvoiceField, FieldSummary> {
  const entries = EVAL_FIELDS.map((key) => {
    const rows = results.map((result) => result[key]);
    const count = (outcome: Outcome) => rows.filter((row) => row.outcome === outcome).length;
    const correct = count("correct");
    const missing = count("missing");
    const wrong = count("wrong");
    const expectedPresent = correct + missing + wrong;
    const summary: FieldSummary = {
      expectedPresent,
      correct,
      missing,
      wrong,
      invented: count("invented"),
      dangerous: rows.filter((row) => row.dangerous).length,
      coverage: expectedPresent === 0 ? null : correct / expectedPresent,
    };
    return [key, summary] as const;
  });
  return Object.fromEntries(entries) as Record<InvoiceField, FieldSummary>;
}
