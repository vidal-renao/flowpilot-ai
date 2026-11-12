// © 2026 VIDAL ECOSYSTEM
// Texto que se convierte en vector (B11, ADR-0012 decisión 4).
// Dato mínimo (constitución §5.1): solo nombre del proveedor, número CHE, moneda y
// descripciones de las líneas. NUNCA IBAN, NUNCA importes, NUNCA fechas.
import { effectiveInvoice } from "@/lib/review/corrections";
import type { Json } from "@/lib/supabase/database.types";

export const MAX_EMBEDDING_CHARS = 4000;

/** Texto para el embedding, o null si no hay datos válidos ni nada que describir. */
export function buildEmbeddingText(extracted: Json | null, reviewed: Json | null): string | null {
  const invoice = effectiveInvoice(extracted, reviewed);
  if (!invoice) return null;

  const parts: string[] = [];
  const add = (value: string | null | undefined) => {
    const text = (value ?? "").replace(/\s+/g, " ").trim();
    if (text !== "" && !parts.includes(text)) parts.push(text);
  };

  add(invoice.supplier_name.value);
  add(invoice.supplier_vat_id.value);
  add(invoice.currency.value);
  for (const line of invoice.lines.value ?? []) add(line.description);

  if (parts.length === 0) return null;
  return parts.join("\n").slice(0, MAX_EMBEDDING_CHARS);
}
