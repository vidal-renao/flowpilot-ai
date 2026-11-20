// © 2026 VIDAL ECOSYSTEM
// Proveedor `local` (B6, ADR-0012): reglas deterministas sobre el texto del PDF, sin red y sin coste.
// Escrito antes del código (TDD). Ningún dato de estos PDFs es real (ver fixtures/README.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { invoiceExtraction } from "@/lib/ai/schema";
import {
  CONFIDENCE,
  extractFromLines,
  findIban,
  findVatId,
  LOCAL_MODEL,
  localProvider,
  parseAmount,
  parseIsoDate,
} from "@/lib/ai/providers/local";

const fixture = (file: string) => new Uint8Array(readFileSync(join(process.cwd(), "tests/contract/fixtures", file)));
const run = (file: string) => localProvider.extractInvoice(fixture(file), { locale: "de" });
const parsed = async (file: string) => invoiceExtraction.parse((await run(file)).raw);

describe("parseAmount: formatos suizo, alemán e inglés", () => {
  it.each([
    ["1'081.00", 1081],
    ["1’081.00", 1081],
    ["1.081,00", 1081],
    ["1081.00", 1081],
    ["1,081.00", 1081],
    ["1 081,00", 1081],
    ["12'345'678.90", 12_345_678.9],
    ["486.45", 486.45],
    ["0.00", 0],
    ["50", 50],
    ["8.1", 8.1],
    ["8,1", 8.1],
  ])("%s → %s", (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });

  it.each(["", "   ", "CHF", "-", "..", "1.2.3.4"])("no inventa un número con %p", (raw) => {
    expect(parseAmount(raw)).toBeNull();
  });
});

describe("parseIsoDate: normaliza a ISO", () => {
  it.each([
    ["06.11.2026", "2026-11-06"],
    ["6.1.2026", "2026-01-06"],
    ["2026-11-06", "2026-11-06"],
    ["06/11/2026", "2026-11-06"],
    ["01.10.2026", "2026-10-01"],
  ])("%s → %s", (raw, expected) => {
    expect(parseIsoDate(raw)).toBe(expected);
  });

  it.each(["31.02.2026", "00.11.2026", "06.13.2026", "2026-02-30", "mañana", "06.11.26"])(
    "no inventa una fecha con %p",
    (raw) => {
      expect(parseIsoDate(raw)).toBeNull();
    },
  );
});

describe("findVatId: CHE suizo", () => {
  it.each([
    ["CHE-123.456.789 MWST", "CHE-123.456.789 MWST"],
    ["CHE-123.456.789 TVA", "CHE-123.456.789 TVA"],
    ["CHE-123.456.789 IVA", "CHE-123.456.789 IVA"],
    ["CHE-123.456.789", "CHE-123.456.789"],
    ["CHE 123 456 789 mwst", "CHE-123.456.789 MWST"],
    ["UID: CHE-987.654.321", "CHE-987.654.321"],
  ])("%p → %p", (raw, expected) => {
    expect(findVatId(raw)).toBe(expected);
  });

  it.each(["CHE-12.345.678", "DE123456789", "sin número de IVA"])("no inventa un CHE con %p", (raw) => {
    expect(findVatId(raw)).toBeNull();
  });

  it("lo que devuelve siempre cumple el patrón del esquema", () => {
    const value = findVatId("CHE 123 456 789 mwst");
    expect(invoiceExtraction.shape.supplier_vat_id.safeParse({ value, confidence: 0.9 }).success).toBe(true);
  });
});

describe("findIban: solo con dígito de control válido", () => {
  it("lee el IBAN con espacios y lo normaliza", () => {
    expect(findIban("IBAN CH93 0076 2011 6238 5295 7")).toBe("CH9300762011623852957");
  });

  it("lee un IBAN sin etiqueta", () => {
    expect(findIban("Zahlung an CH9300762011623852957 bitte")).toBe("CH9300762011623852957");
  });

  it("descarta un IBAN con dígito de control inválido en vez de inventarlo", () => {
    expect(findIban("IBAN CH94 0076 2011 6238 5295 7")).toBeNull();
  });

  it.each(["sin iban", "CH93", ""])("no inventa un IBAN con %p", (raw) => {
    expect(findIban(raw)).toBeNull();
  });
});

describe("extractFromLines: coherencia aritmética", () => {
  const base = ["Muster AG", "Total CHF 1081.00", "MWST 8.1% CHF 81.00"];

  it("deriva el neto cuando solo hay total e IVA, con confianza media", () => {
    const data = extractFromLines(base);
    expect(data.total_amount).toEqual({ value: 1081, confidence: CONFIDENCE.label });
    expect(data.vat_amount).toEqual({ value: 81, confidence: CONFIDENCE.label });
    expect(data.net_amount).toEqual({ value: 1000, confidence: CONFIDENCE.derived });
  });

  it("deriva el total cuando solo hay neto e IVA", () => {
    const data = extractFromLines(["Muster AG", "Netto CHF 1000.00", "MWST 8.1% CHF 81.00"]);
    expect(data.total_amount).toEqual({ value: 1081, confidence: CONFIDENCE.derived });
  });

  it("deriva el IVA cuando solo hay neto y total", () => {
    const data = extractFromLines(["Muster AG", "Netto CHF 1000.00", "Total CHF 1081.00"]);
    expect(data.vat_amount).toEqual({ value: 81, confidence: CONFIDENCE.derived });
  });

  it("nunca pisa un importe leído con uno derivado", () => {
    const data = extractFromLines(["Muster AG", "Netto CHF 999.00", "MWST 8.1% CHF 81.00", "Total CHF 1081.00"]);
    expect(data.net_amount).toEqual({ value: 999, confidence: CONFIDENCE.label });
    expect(data.total_amount).toEqual({ value: 1081, confidence: CONFIDENCE.label });
    expect(data.vat_amount).toEqual({ value: 81, confidence: CONFIDENCE.label });
  });

  it("deriva el tipo de IVA desde los importes y lo deja en un valor permitido", () => {
    const data = extractFromLines(["Muster AG", "Netto CHF 1000.00", "MWST CHF 81.00"]);
    expect(data.vat_rate).toEqual({ value: 8.1, confidence: CONFIDENCE.derived });
  });

  it("no deriva un tipo de IVA que no exista en Suiza", () => {
    const data = extractFromLines(["Muster AG", "Netto CHF 1000.00", "MWST CHF 70.00"]);
    expect(data.vat_rate.value).toBeNull();
    expect(data.vat_rate.confidence).toBe(CONFIDENCE.none);
  });

  it("no deriva nada con un solo importe", () => {
    const data = extractFromLines(["Muster AG", "Total CHF 1081.00"]);
    expect(data.net_amount.value).toBeNull();
    expect(data.vat_amount.value).toBeNull();
  });
});

describe("extractFromLines: nunca inventa", () => {
  it("texto sin ningún dato de factura: todo a null con confianza 0", () => {
    const data = extractFromLines(["Hola", "esto no es una factura", "ni lo pretende"]);
    for (const key of ["supplier_vat_id", "invoice_number", "invoice_date", "due_date", "currency", "net_amount", "vat_rate", "vat_amount", "total_amount", "iban", "lines"] as const) {
      expect(data[key]).toEqual({ value: null, confidence: 0 });
    }
  });

  it("sin texto: todos los campos a null con confianza 0", () => {
    const data = extractFromLines([]);
    for (const field of Object.values(data)) {
      expect(field.value).toBeNull();
      expect(field.confidence).toBe(0);
    }
  });

  it("la etiqueta no se confunde con una palabra que la contenga", () => {
    // «Nettoyage» contiene «net»: no puede dar un importe neto.
    const data = extractFromLines(["Beispiel GmbH", "Nettoyage bureaux EUR 400.00"]);
    expect(data.net_amount.value).toBeNull();
  });

  it("la salida siempre cumple el esquema, aunque el texto sea ruido", () => {
    expect(invoiceExtraction.safeParse(extractFromLines(["%%%", "1.2.3.4", "CHE-1"])).success).toBe(true);
  });
});

describe("localProvider: factura en CHF con texto", () => {
  it("extrae todos los campos del PDF alemán", async () => {
    const data = await parsed("factura-chf.pdf");
    expect(data.supplier_name.value).toBe("Muster Elektro AG (FICTICIO)");
    expect(data.supplier_vat_id.value).toBe("CHE-123.456.789 MWST");
    expect(data.invoice_number.value).toBe("2026-0417");
    expect(data.invoice_date.value).toBe("2026-11-06");
    expect(data.due_date.value).toBe("2026-12-06");
    expect(data.currency.value).toBe("CHF");
    expect(data.net_amount.value).toBe(1000);
    expect(data.vat_rate.value).toBe(8.1);
    expect(data.vat_amount.value).toBe(81);
    expect(data.total_amount.value).toBe(1081);
    expect(data.iban.value).toBe("CH9300762011623852957");
    expect(data.lines.value).toEqual([{ description: "Installation Steckdosen", quantity: null, amount: 1000 }]);
  });

  it("marca con confianza alta lo que lleva etiqueta y media lo deducido", async () => {
    const data = await parsed("factura-chf.pdf");
    expect(data.invoice_number.confidence).toBeGreaterThanOrEqual(0.9);
    expect(data.total_amount.confidence).toBeGreaterThanOrEqual(0.9);
    expect(data.invoice_date.confidence).toBeGreaterThanOrEqual(0.9);
    expect(data.supplier_name.confidence).toBe(CONFIDENCE.position);
    expect(data.net_amount.confidence).toBe(CONFIDENCE.derived);
  });
});

describe("localProvider: factura en EUR con dos líneas", () => {
  it("extrae los campos del PDF francés y deja el vencimiento a null", async () => {
    const data = await parsed("factura-eur-lineas.pdf");
    expect(data.supplier_name.value).toBe("Beispiel Reinigung GmbH (FICTICIO)");
    expect(data.supplier_vat_id.value).toBe("CHE-987.654.321 MWST");
    expect(data.invoice_number.value).toBe("F-889");
    expect(data.invoice_date.value).toBe("2026-10-01");
    expect(data.currency.value).toBe("EUR");
    expect(data.vat_rate.value).toBe(8.1);
    expect(data.vat_amount.value).toBe(36.45);
    expect(data.total_amount.value).toBe(486.45);
    expect(data.net_amount.value).toBe(450);
    expect(data.lines.value?.map((line) => line.amount)).toEqual([400, 50]);
  });

  it("sin vencimiento y sin IBAN en el documento: null con confianza 0", async () => {
    const data = await parsed("factura-eur-lineas.pdf");
    expect(data.due_date).toEqual({ value: null, confidence: 0 });
    expect(data.iban).toEqual({ value: null, confidence: 0 });
  });
});

describe("localProvider: PDF escaneado sin capa de texto", () => {
  it("devuelve todos los campos a null con confianza 0 y marca el diagnóstico no_text_layer", async () => {
    const result = await run("factura-escaneada-sin-texto.pdf");
    const data = invoiceExtraction.parse(result.raw);
    for (const field of Object.values(data)) {
      expect(field.value).toBeNull();
      expect(field.confidence).toBe(0);
    }
    expect(result.diagnostic).toBe("no_text_layer");
  });

  it("un PDF ilegible lanza: es un fallo técnico recuperable, no un documento sin texto (decisión Vidal 2026-11-20)", async () => {
    await expect(localProvider.extractInvoice(new Uint8Array([1, 2, 3]), { locale: "de" })).rejects.toThrow();
  });
});

describe("localProvider: contrato y coste", () => {
  it("se identifica como local", () => {
    expect(localProvider.name).toBe("local");
  });

  it.each(["factura-chf.pdf", "factura-eur-lineas.pdf", "factura-escaneada-sin-texto.pdf"])(
    "%s: sin coste, sin tokens y con el modelo del proveedor",
    async (file) => {
      const { usage } = await run(file);
      expect(usage).toEqual({ model: LOCAL_MODEL, inputTokens: 0, outputTokens: 0, costUsd: 0 });
      expect(LOCAL_MODEL).toBe("local-rules-v1");
    },
  );

  it.each(["factura-chf.pdf", "factura-eur-lineas.pdf", "factura-escaneada-sin-texto.pdf"])(
    "%s: la salida pasa el esquema sin retoques",
    async (file) => {
      expect(invoiceExtraction.safeParse((await run(file)).raw).success).toBe(true);
    },
  );

  it("es determinista: dos llamadas sobre el mismo PDF dan lo mismo", async () => {
    const [first, second] = await Promise.all([run("factura-chf.pdf"), run("factura-chf.pdf")]);
    expect(first.raw).toEqual(second.raw);
  });
});
