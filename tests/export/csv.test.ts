// © 2026 VIDAL ECOSYSTEM
// Export CSV (spec 005, REQ-B5-10). ADR-0004: UTF-8 con BOM, `;`, punto decimal.
import { describe, expect, it } from "vitest";

import { BOM, buildCsv, CSV_COLUMNS, csvFileName, type ExportRow } from "@/lib/export/csv";
import type { InvoiceExtraction } from "@/lib/ai/schema";

const sure = <T>(value: T) => ({ value, confidence: 1 });

function invoice(overrides: Partial<Record<string, unknown>> = {}): InvoiceExtraction {
  return {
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
    lines: sure([]),
    ...overrides,
  } as InvoiceExtraction;
}

const row = (over: Partial<ExportRow> = {}): ExportRow => ({
  documentId: "a0000000-0000-4000-8000-000000000001",
  fileName: "factura.pdf",
  invoice: invoice(),
  approvedAt: "2026-11-09T18:07:28.494Z",
  category: "Material",
  ...over,
});

const lines = (csv: string) => csv.replace(BOM, "").trimEnd().split("\r\n");
const line = (csv: string, n: number): string => {
  const found = lines(csv)[n];
  if (found === undefined) throw new Error(`sin línea ${n}`);
  return found;
};

describe("buildCsv", () => {
  it("empieza por el BOM y separa con punto y coma", () => {
    const csv = buildCsv([row()]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(line(csv, 0).split(";")).toContain("total");
  });

  it("escribe los importes con punto decimal y dos decimales", () => {
    const cells = line(buildCsv([row()]), 1).split(";");
    expect(cells).toContain("1000.00");
    expect(cells).toContain("1081.00");
    expect(cells).toContain("8.1");
    expect(cells.some((c) => c.includes(","))).toBe(false);
  });

  it("usa fin de línea CRLF y una fila por documento", () => {
    const csv = buildCsv([row(), row({ documentId: "a0000000-0000-4000-8000-000000000002" })]);
    expect(csv).toContain("\r\n");
    expect(lines(csv)).toHaveLength(3);
  });

  it("neutraliza las celdas que empiezan por =, +, - o @", () => {
    for (const peligro of ["=1+1", "+1", "-1", "@SUM(A1)"]) {
      const cells = line(buildCsv([row({ invoice: invoice({ supplier_name: sure(peligro) }) })]), 1);
      expect(cells).toContain(`'${peligro}`);
      expect(cells.includes(`;${peligro}`)).toBe(false);
    }
  });

  it("entrecomilla lo que lleva punto y coma, comillas o saltos de línea", () => {
    const csv = buildCsv([row({ invoice: invoice({ supplier_name: sure('A; "B"\nC') }) })]);
    expect(csv).toContain('"A; ""B""\nC"');
  });

  it("deja la celda vacía cuando el dato es desconocido", () => {
    const cells = line(buildCsv([row({ invoice: invoice({ iban: { value: null, confidence: 0 } }) })]), 1).split(";");
    expect(cells.at(-3)).toBe("");
  });

  // B11: la categoría contable es la última columna, para no mover las que ya existían.
  it("lleva la categoría contable como última columna", () => {
    expect(CSV_COLUMNS.at(-1)).toBe("categoria");
    const csv = buildCsv([row({ category: "Fahrzeugkosten" })]);
    expect(line(csv, 0).split(";").at(-1)).toBe("categoria");
    expect(line(csv, 1).split(";").at(-1)).toBe("Fahrzeugkosten");
  });

  it("deja la categoría vacía cuando nadie la ha decidido", () => {
    expect(line(buildCsv([row({ category: null })]), 1).split(";").at(-1)).toBe("");
  });

  it("no cambia el orden de las columnas anteriores", () => {
    expect(CSV_COLUMNS.slice(0, -1)).toEqual([
      "documento_id",
      "archivo",
      "proveedor",
      "che",
      "numero",
      "fecha",
      "vencimiento",
      "moneda",
      "neto",
      "iva_tipo",
      "iva",
      "total",
      "iban",
      "aprobado_el",
    ]);
  });

  it("exporta el nombre del archivo cuando no hay datos extraídos", () => {
    const fila = line(buildCsv([row({ invoice: null })]), 1);
    expect(fila).toContain("factura.pdf");
  });

  it("sin documentos devuelve solo la cabecera", () => {
    expect(lines(buildCsv([]))).toHaveLength(1);
  });
});

describe("csvFileName", () => {
  it("lleva la fecha suiza y la extensión", () => {
    expect(csvFileName("Sanitär Beispiel GmbH", new Date("2026-11-09T23:30:00Z"))).toBe("flowpilot-sanitar-beispiel-gmbh-2026-11-10.csv");
  });
});
