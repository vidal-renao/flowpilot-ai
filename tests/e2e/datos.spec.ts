// © 2026 VIDAL ECOSYSTEM
// Guarda del doble: los datos del E2E tienen que encajar en los esquemas de verdad.
// Sin esto, el doble podría «pasar» con datos que Supabase rechazaría y el E2E no
// probaría nada. Se comprueba con los mismos Zod que usa la aplicación.
import { expect, test } from "@playwright/test";
import { invoiceExtraction } from "@/lib/ai/schema";
import { effectiveInvoice } from "@/lib/review/corrections";
import { RULE_CODES as CODIGOS_REALES, validationResult } from "@/lib/validation/schema";
import { RULE_CODES, seed, VALIDATION_CONTEXT } from "./stub/fixtures.mts";

test.describe("Datos de prueba", () => {
  test("los códigos de regla del doble son los de la aplicación", () => {
    expect([...RULE_CODES]).toEqual([...CODIGOS_REALES]);
  });

  test("cada borrador encaja en `invoiceExtraction` y cada validación en `validationResult`", () => {
    const documentos = seed().documents;
    expect(documentos).toHaveLength(4);

    for (const documento of documentos) {
      const nombre = String(documento.original_name);
      const extracted = documento.extracted ?? null;
      const validation = documento.validation ?? null;
      if (extracted !== null) {
        // `effectiveInvoice` es lo que usan las pantallas: si pasa por ahí, la interfaz lo verá.
        expect(effectiveInvoice(extracted, null), nombre).not.toBeNull();
        expect(typeof extracted === "object" && !Array.isArray(extracted), nombre).toBe(true);
        const sinMeta = Object.fromEntries(
          Object.entries(extracted).filter(([clave]) => !["provider", "model", "schema_version"].includes(clave)),
        );
        expect(invoiceExtraction.safeParse(sinMeta).success, nombre).toBe(true);
      }
      if (validation !== null) {
        expect(validationResult.safeParse(validation).success, nombre).toBe(true);
      }
    }
  });

  test("todo documento tiene contexto de validación: sin él no se puede guardar una corrección", () => {
    for (const documento of seed().documents) {
      expect(VALIDATION_CONTEXT[String(documento.id)], String(documento.original_name)).toBeDefined();
    }
  });
});
