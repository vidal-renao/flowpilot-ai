// © 2026 VIDAL ECOSYSTEM
// Correcciones humanas sobre el borrador (spec 005, ADR-0011). El borrador de la IA no se modifica:
// las correcciones viven en `documents.reviewed` y se validan con el mismo esquema de B3.
import { z } from "zod";
import { invoiceExtraction, type InvoiceExtraction } from "@/lib/ai/schema";
import type { Json } from "@/lib/supabase/database.types";

/** Campos de cabecera editables (D4). Las líneas no. */
export const EDITABLE_FIELDS = [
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
] as const;

export type EditableField = (typeof EDITABLE_FIELDS)[number];

const shape = invoiceExtraction.shape;
const correctionsSchema = z
  .strictObject({
    supplier_name: shape.supplier_name.shape.value,
    supplier_vat_id: shape.supplier_vat_id.shape.value,
    invoice_number: shape.invoice_number.shape.value,
    invoice_date: shape.invoice_date.shape.value,
    due_date: shape.due_date.shape.value,
    currency: shape.currency.shape.value,
    net_amount: shape.net_amount.shape.value,
    vat_rate: shape.vat_rate.shape.value,
    vat_amount: shape.vat_amount.shape.value,
    total_amount: shape.total_amount.shape.value,
    iban: shape.iban.shape.value,
  })
  .partial();

export type Corrections = z.infer<typeof correctionsSchema>;

const NUMERIC = new Set<string>(["net_amount", "vat_rate", "vat_amount", "total_amount"]);
const META_KEYS = new Set(["provider", "model", "schema_version", "doubtful"]);

function isEditable(key: string): key is EditableField {
  return (EDITABLE_FIELDS as readonly string[]).includes(key);
}

/** Convierte lo escrito en el formulario. Acepta `1'081.00` y `1081,50`. Vacío = desconocido. */
function normalize(key: EditableField, raw: string): string | number | null {
  const text = raw.trim();
  if (text === "") return null;
  if (NUMERIC.has(key)) {
    const cleaned = text.replace(/['\s]/g, "").replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
  }
  if (key === "iban") return text.replace(/\s+/g, "").toUpperCase();
  return text;
}

export function parseCorrections(form: Record<string, string | undefined>):
  | { ok: true; values: Corrections }
  | { ok: false; fields: EditableField[] } {
  const candidate: Record<string, string | number | null> = {};
  for (const [key, raw] of Object.entries(form)) {
    if (raw !== undefined && isEditable(key)) candidate[key] = normalize(key, raw);
  }
  const parsed = correctionsSchema.safeParse(candidate);
  if (parsed.success) return { ok: true, values: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))].filter(isEditable);
  return { ok: false, fields };
}

/** Aplica las correcciones: cada campo corregido pasa a confianza 1 (lo confirmó una persona). */
export function applyCorrections(base: InvoiceExtraction, values: Corrections): InvoiceExtraction {
  const next: InvoiceExtraction = { ...base };
  for (const key of EDITABLE_FIELDS) {
    if (key in values) {
      // El esquema parcial garantiza que el valor tiene el tipo del campo.
      Object.assign(next, { [key]: { value: values[key] ?? null, confidence: 1 } });
    }
  }
  return invoiceExtraction.parse(next);
}

function withoutMeta(value: Json): Record<string, Json | undefined> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !META_KEYS.has(key)));
}

/** Datos que valen ahora: la revisión si existe; si no, el borrador. Null si no hay datos válidos. */
export function effectiveInvoice(extracted: Json | null, reviewed: Json | null): InvoiceExtraction | null {
  const source = reviewed ?? extracted;
  if (source === null) return null;
  const parsed = invoiceExtraction.safeParse(withoutMeta(source));
  return parsed.success ? parsed.data : null;
}

export function isSimulated(extracted: Json | null): boolean {
  return typeof extracted === "object" && extracted !== null && !Array.isArray(extracted) && extracted.provider === "simulated";
}
