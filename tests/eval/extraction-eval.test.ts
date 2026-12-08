// © 2026 VIDAL ECOSYSTEM
// Conjunto de evaluación sintético (spec 006, FP-Q05/FP-Q06). Todos los datos son inventados.
// `EVAL_REPORT=1 npm run eval:extraction` imprime la tabla por campo.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { invoiceExtraction } from "@/lib/ai/schema";
import { localProvider } from "@/lib/ai/providers/local";
import { evaluateCase, EVAL_FIELDS, summarize, type CaseResult, type ExpectedInvoice } from "./evaluate";

type EvalCase = { id: string; description: string; expected: ExpectedInvoice };

const dir = join(process.cwd(), "tests/eval");
const cases = JSON.parse(readFileSync(join(dir, "cases.json"), "utf8")) as EvalCase[];
const load = (path: string) => new Uint8Array(readFileSync(path));
const extract = async (id: string) => {
  const { raw } = await localProvider.extractInvoice(load(join(dir, "fixtures", `${id}.pdf`)), { locale: "de" });
  return invoiceExtraction.parse(raw);
};

const results = new Map<string, CaseResult>();

describe("conjunto sintético: proveedor local", () => {
  it("hay al menos 6 casos con verdad conocida", () => {
    expect(cases.length).toBeGreaterThanOrEqual(6);
  });

  it.each(cases.map((c) => [c.id, c] as const))("%s: cumple el esquema", async (id) => {
    await expect(extract(id)).resolves.toBeDefined();
  });

  it("evalúa todos los campos de todos los casos y los resume", async () => {
    for (const item of cases) results.set(item.id, evaluateCase(item.expected, await extract(item.id)));
    const summary = summarize([...results.values()]);

    console.table(
      Object.fromEntries(
        EVAL_FIELDS.map((key) => {
          const s = summary[key];
          return [key, { esperados: s.expectedPresent, ok: s.correct, faltan: s.missing, mal: s.wrong, inventados: s.invented, peligrosos: s.dangerous }];
        }),
      ),
    );

    // Línea base: sobre este conjunto sintético hoy no falla nada. Es una red contra regresiones,
    // no una cifra de precisión: con documentos reales el resultado será distinto.
    const failures = cases.flatMap((item) =>
      EVAL_FIELDS.flatMap((key) => {
        const outcome = results.get(item.id)?.[key].outcome;
        return outcome === "correct" || outcome === "absent_ok" ? [] : [`${item.id}.${key}=${outcome}`];
      }),
    );
    expect(failures).toEqual([]);
    expect(EVAL_FIELDS.reduce((sum, key) => sum + summary[key].dangerous, 0)).toBe(0);
  });
});

describe("casos de fallo", () => {
  it("PDF escaneado sin texto: diagnóstico no_text_layer y todo a null", async () => {
    const pdf = load(join(process.cwd(), "tests/contract/fixtures/factura-escaneada-sin-texto.pdf"));
    const result = await localProvider.extractInvoice(pdf, { locale: "de" });
    expect(result.diagnostic).toBe("no_text_layer");
    const parsed = invoiceExtraction.parse(result.raw);
    expect(EVAL_FIELDS.every((key) => parsed[key].value === null && parsed[key].confidence === 0)).toBe(true);
  });

  it("PDF corrupto: el proveedor lanza (fallo técnico recuperable, no «sin texto»)", async () => {
    const corrupt = new Uint8Array(Buffer.from("%PDF-1.4\nesto no es un pdf valido\n%%EOF\n", "latin1"));
    await expect(localProvider.extractInvoice(corrupt, { locale: "de" })).rejects.toThrow();
  });
});
