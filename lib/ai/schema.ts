// © 2026 VIDAL ECOSYSTEM
// Esquema común de factura suiza (spec 003). Toda salida de IA pasa por aquí antes de guardarse.
import { z } from "zod";

export const SCHEMA_VERSION = 1;

const field = <T extends z.ZodType>(value: T) =>
  z.strictObject({ value: value.nullable(), confidence: z.number().min(0).max(1) });

const money = z
  .number()
  .nonnegative()
  .max(100_000_000)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Máximo 2 decimales");

const line = z.strictObject({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().nonnegative().max(1_000_000).nullable(),
  amount: money.nullable(),
});

export const invoiceExtraction = z.strictObject({
  supplier_name: field(z.string().trim().min(1).max(200)),
  supplier_vat_id: field(z.string().regex(/^CHE-\d{3}\.\d{3}\.\d{3}( (MWST|TVA|IVA))?$/)),
  invoice_number: field(z.string().trim().min(1).max(64)),
  invoice_date: field(z.iso.date()),
  due_date: field(z.iso.date()),
  currency: field(z.enum(["CHF", "EUR"])),
  net_amount: field(money),
  vat_rate: field(z.union([z.literal(8.1), z.literal(2.6), z.literal(3.8), z.literal(0)])),
  vat_amount: field(money),
  total_amount: field(money),
  iban: field(z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/)),
  lines: field(z.array(line).max(50)),
});

export type InvoiceExtraction = z.infer<typeof invoiceExtraction>;
export type InvoiceField = keyof InvoiceExtraction;

export const REQUIRED_FIELDS = ["supplier_name", "invoice_number", "invoice_date", "total_amount", "currency"] as const;

/** Confianza del documento: la mínima de los campos obligatorios. */
export function requiredConfidence(data: InvoiceExtraction): number {
  return Math.min(...REQUIRED_FIELDS.map((key) => data[key].confidence));
}

/** Campos con confianza por debajo del umbral (REQ-B3-07). Se guardan igualmente. */
export function doubtfulFields(data: InvoiceExtraction, threshold: number): InvoiceField[] {
  return (Object.keys(data) as InvoiceField[]).filter((key) => data[key].confidence < threshold);
}
