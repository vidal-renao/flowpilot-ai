// © 2026 VIDAL ECOSYSTEM
// Resultado de la validación (spec 004): códigos y campos, nunca valores del documento (REQ-B4-06).
import { z } from "zod";

export const RULE_CODES = [
  "required_fields",
  "vat_rate",
  "vat_amount",
  "total_amount",
  "iban_checksum",
  "iban_qr",
  "uid_checksum",
  "dates",
  "duplicate",
  "iban_changed",
  "low_confidence",
] as const;

export const VALIDATION_SCHEMA_VERSION = 1;

const fieldName = z.enum([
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
  "lines",
]);

export const ruleResult = z.strictObject({
  code: z.enum(RULE_CODES),
  status: z.enum(["ok", "warn", "fail"]),
  field: fieldName.nullable(),
});

export const validationResult = z.strictObject({
  schema_version: z.literal(VALIDATION_SCHEMA_VERSION),
  auto_approvable: z.boolean(),
  rules: z.array(ruleResult).length(RULE_CODES.length),
});

export type RuleResult = z.infer<typeof ruleResult>;
export type ValidationResult = z.infer<typeof validationResult>;
