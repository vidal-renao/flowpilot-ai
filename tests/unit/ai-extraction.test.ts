// © 2026 VIDAL ECOSYSTEM
// Adaptador de IA, esquema de factura y proveedor simulado (REQ-B3-01, 02 y 07).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { doubtfulFields, invoiceExtraction, requiredConfidence, SCHEMA_VERSION, type InvoiceExtraction } from "@/lib/ai/schema";
import { simulatedProvider } from "@/lib/ai/providers/simulated";

const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.7\n${text}`);
const context = { locale: "de" } as const;

afterEach(() => {
  vi.unstubAllGlobals();
});

async function sample(): Promise<InvoiceExtraction> {
  return invoiceExtraction.parse((await simulatedProvider.extractInvoice(pdf("a"), context)).raw);
}

describe("proveedor simulado", () => {
  it("devuelve una factura válida para el esquema", async () => {
    const result = await simulatedProvider.extractInvoice(pdf("a"), context);
    expect(invoiceExtraction.safeParse(result.raw).success).toBe(true);
    expect(simulatedProvider.name).toBe("simulated");
  });

  it("es determinista y distingue documentos", async () => {
    const a1 = (await simulatedProvider.extractInvoice(pdf("a"), context)).raw;
    const a2 = (await simulatedProvider.extractInvoice(pdf("a"), context)).raw;
    const b = (await simulatedProvider.extractInvoice(pdf("b"), context)).raw;
    expect(a1).toEqual(a2);
    expect(invoiceExtraction.parse(a1).invoice_number.value).not.toBe(invoiceExtraction.parse(b).invoice_number.value);
  });

  it("no usa la red y no cuesta nada", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { usage } = await simulatedProvider.extractInvoice(pdf("a"), context);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(usage).toEqual({ model: "simulated-v1", inputTokens: 0, outputTokens: 0, costUsd: 0 });
  });

  it("los importes cuadran con el IVA suizo", async () => {
    const data = await sample();
    const net = data.net_amount.value ?? 0;
    const vat = data.vat_amount.value ?? 0;
    expect(data.vat_rate.value).toBe(8.1);
    expect(vat).toBeCloseTo(Math.round(net * 8.1) / 100, 2);
    expect(data.total_amount.value).toBeCloseTo(net + vat, 2);
  });

  it("se identifica como simulado en el proveedor", async () => {
    expect((await sample()).supplier_name.value).toContain("simulado");
  });
});

describe("esquema de factura", () => {
  const mutate = async (change: (data: Record<string, unknown>) => void) => {
    const data = structuredClone((await simulatedProvider.extractInvoice(pdf("a"), context)).raw) as Record<string, unknown>;
    change(data);
    return invoiceExtraction.safeParse(data).success;
  };

  it("tiene versión", () => {
    expect(SCHEMA_VERSION).toBe(1);
  });

  it.each([
    ["un campo extra", (d: Record<string, unknown>) => (d.notas = { value: "x", confidence: 1 })],
    ["un campo ausente", (d: Record<string, unknown>) => delete d.iban],
    ["confianza fuera de rango", (d: Record<string, unknown>) => (d.iban = { value: null, confidence: 1.2 })],
    ["tipo de IVA no suizo", (d: Record<string, unknown>) => (d.vat_rate = { value: 7.7, confidence: 1 })],
    ["número IVA mal formado", (d: Record<string, unknown>) => (d.supplier_vat_id = { value: "CHE123456789", confidence: 1 })],
    ["moneda no admitida", (d: Record<string, unknown>) => (d.currency = { value: "USD", confidence: 1 })],
    ["importe negativo", (d: Record<string, unknown>) => (d.total_amount = { value: -1, confidence: 1 })],
    ["importe con 3 decimales", (d: Record<string, unknown>) => (d.total_amount = { value: 10.005, confidence: 1 })],
    ["fecha no ISO", (d: Record<string, unknown>) => (d.invoice_date = { value: "06.11.2026", confidence: 1 })],
    ["más de 50 líneas", (d: Record<string, unknown>) => (d.lines = { value: Array.from({ length: 51 }, () => ({ description: "x", quantity: 1, amount: 1 })), confidence: 1 })],
  ])("rechaza %s", async (_name, change) => {
    expect(await mutate(change)).toBe(false);
  });

  it("acepta valores desconocidos como null", async () => {
    expect(await mutate((d) => (d.iban = { value: null, confidence: 0 }))).toBe(true);
  });
});

describe("confianza", () => {
  it("la del documento es la mínima de los campos obligatorios", async () => {
    const data = await sample();
    expect(requiredConfidence({ ...data, invoice_number: { value: "R-1", confidence: 0.4 }, iban: { value: null, confidence: 0 } })).toBe(0.4);
  });

  it("marca como dudosos los campos bajo el umbral", async () => {
    const data = await sample();
    expect(doubtfulFields({ ...data, iban: { value: null, confidence: 0.5 } }, 0.8)).toContain("iban");
    expect(doubtfulFields(data, 0.8)).toEqual(["due_date"]);
  });
});

describe("REQ-B3-01", () => {
  it("ninguna ruta ni módulo fuera de lib/ai/providers importa un SDK de IA", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|mts)$/.test(entry)) files.push(path);
      }
    };
    for (const dir of ["app", "lib", "worker", "scripts"]) walk(join(process.cwd(), dir));
    const offenders = files.filter(
      (file) => !file.includes(join("lib", "ai", "providers")) && /from ["'](openai|@anthropic-ai\/sdk)["']/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

describe("providerFor", () => {
  it("devuelve el simulado", async () => {
    const { providerFor } = await import("@/lib/ai");
    expect(providerFor("simulated")).toBe(simulatedProvider);
  });

  it.each(["openai", "anthropic"] as const)("%s aún no existe y falla sin red", async (name) => {
    const { providerFor } = await import("@/lib/ai");
    expect(() => providerFor(name)).toThrow(/no implementado/);
  });
});
