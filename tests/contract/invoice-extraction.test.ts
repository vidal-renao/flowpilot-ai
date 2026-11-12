// © 2026 VIDAL ECOSYSTEM
// Contrato de extracción (spec 003, T6): todo proveedor registrado debe cumplirlo con los mismos PDFs.
// Al añadir openai o anthropic, entran en CONTRACT_PROVIDERS y estos tests deben pasar sin cambios.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { providerFor } from "@/lib/ai";
import { invoiceExtraction, requiredConfidence } from "@/lib/ai/schema";
import type { ProviderName } from "@/lib/ai/types";
import { isPdf } from "@/lib/webhook/verify";

const CONTRACT_PROVIDERS: ProviderName[] = ["simulated", "local"];
const dir = join(process.cwd(), "tests/contract/fixtures");
const fixtures = readdirSync(dir).filter((file) => file.endsWith(".pdf"));
const load = (file: string) => new Uint8Array(readFileSync(join(dir, file)));

describe("PDFs de contrato", () => {
  it("hay al menos tres casos y todos pasan la validación de entrada", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(3);
    for (const file of fixtures) expect(isPdf(load(file))).toBe(true);
  });
});

describe.each(CONTRACT_PROVIDERS)("proveedor %s", (name) => {
  const provider = providerFor(name);

  it.each(fixtures)("%s: salida válida para el esquema", async (file) => {
    const { raw } = await provider.extractInvoice(load(file), { locale: "de" });
    const parsed = invoiceExtraction.safeParse(raw);
    expect(parsed.success).toBe(true);
  });

  it.each(fixtures)("%s: métricas de uso coherentes", async (file) => {
    const { usage } = await provider.extractInvoice(load(file), { locale: "de" });
    expect(usage.model).toMatch(/^[\w.:-]{1,80}$/);
    for (const value of [usage.inputTokens, usage.outputTokens, usage.costUsd]) expect(value).toBeGreaterThanOrEqual(0);
  });

  it.each(fixtures)("%s: confianza del documento entre 0 y 1", async (file) => {
    const parsed = invoiceExtraction.parse((await provider.extractInvoice(load(file), { locale: "de" })).raw);
    const confidence = requiredConfidence(parsed);
    expect(confidence).toBeGreaterThanOrEqual(0);
    expect(confidence).toBeLessThanOrEqual(1);
  });
});
