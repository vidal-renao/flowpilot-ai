// © 2026 VIDAL ECOSYSTEM
// Texto del embedding (B11): dato mínimo, sin IBAN, sin importes y sin fechas (constitución §5.1).
import { describe, expect, it } from "vitest";

import { buildEmbeddingText, MAX_EMBEDDING_CHARS } from "@/lib/embeddings/text";
import type { Json } from "@/lib/supabase/database.types";

const sure = (value: Json) => ({ value, confidence: 0.95 });
const draft = (overrides: Record<string, Json> = {}): Json => ({
  supplier_name: sure("Muster   Elektro AG"),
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
  lines: sure([
    { description: "Installation Schaltschrank", quantity: 1, amount: 800 },
    { description: "Kabel NYM 3x1.5", quantity: 40, amount: 200 },
  ]),
  provider: "simulated",
  ...overrides,
});

describe("buildEmbeddingText", () => {
  it("solo proveedor, número CHE, moneda y descripciones de las líneas", () => {
    expect(buildEmbeddingText(draft(), null)).toBe(
      ["Muster Elektro AG", "CHE-109.322.551 MWST", "CHF", "Installation Schaltschrank", "Kabel NYM 3x1.5"].join("\n"),
    );
  });

  it("nunca el IBAN, ni importes, ni fechas", () => {
    const text = buildEmbeddingText(draft(), null) ?? "";
    for (const forbidden of ["CH9300762011623852957", "1081", "1000", "8.1", "2026-11-02", "2026-12-02", "2026-0417", "800", "40"]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
  });

  it("la revisión manda sobre el borrador", () => {
    const reviewed = draft({ supplier_name: sure("Sanitär Beispiel GmbH") });
    expect(buildEmbeddingText(draft(), reviewed)).toContain("Sanitär Beispiel GmbH");
    expect(buildEmbeddingText(draft(), reviewed)).not.toContain("Muster Elektro AG");
  });

  it("no repite valores y aguanta campos desconocidos", () => {
    const text = buildEmbeddingText(
      draft({
        supplier_vat_id: { value: null, confidence: 0 },
        currency: { value: null, confidence: 0 },
        lines: sure([
          { description: "Kabel", quantity: null, amount: null },
          { description: "Kabel", quantity: null, amount: null },
        ]),
      }),
      null,
    );
    expect(text).toBe("Muster Elektro AG\nKabel");
  });

  it("recorta a 4000 caracteres", () => {
    const lines = Array.from({ length: 50 }, (_, i) => ({ description: `${i} ${"x".repeat(190)}`, quantity: null, amount: null }));
    const text = buildEmbeddingText(draft({ lines: sure(lines) }), null) ?? "";
    expect(text.length).toBe(MAX_EMBEDDING_CHARS);
  });

  it("sin datos válidos o sin nada que describir: null", () => {
    expect(buildEmbeddingText(null, null)).toBeNull();
    expect(buildEmbeddingText({ roto: true }, null)).toBeNull();
    expect(
      buildEmbeddingText(
        draft({
          supplier_name: { value: null, confidence: 0 },
          supplier_vat_id: { value: null, confidence: 0 },
          currency: { value: null, confidence: 0 },
          lines: { value: null, confidence: 0 },
        }),
        null,
      ),
    ).toBeNull();
  });
});
