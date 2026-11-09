// © 2026 VIDAL ECOSYSTEM
// Reglas deterministas de factura suiza (spec 004, ADR-0010). Sin IA, red ni base de datos:
// duplicados y cambio de IBAN llegan ya calculados en el contexto.
import { doubtfulFields, REQUIRED_FIELDS, type InvoiceExtraction, type InvoiceField } from "@/lib/ai/schema";
import { amountsMatch, vatMatches } from "@/lib/validation/amounts";
import { isQrIban, isValidIban } from "@/lib/validation/iban";
import { RULE_CODES, VALIDATION_SCHEMA_VERSION, type RuleResult, type ValidationResult } from "@/lib/validation/schema";
import { isValidUid } from "@/lib/validation/uid";

export { RULE_CODES };

export type RuleContext = {
  /** Otro documento del mismo espacio con la misma clave de duplicado o el mismo archivo. */
  duplicate: boolean;
  /** El último documento del mismo proveedor tenía otro IBAN. */
  ibanChanged: boolean;
  /** Fecha de hoy en ISO (AAAA-MM-DD), inyectada para que las reglas sean deterministas. */
  today: string;
  minConfidence: number;
};

type Code = RuleResult["code"];
const ok = (code: Code): RuleResult => ({ code, status: "ok", field: null });
const warn = (code: Code, field: InvoiceField | null): RuleResult => ({ code, status: "warn", field });
const fail = (code: Code, field: InvoiceField | null): RuleResult => ({ code, status: "fail", field });

export function validateInvoice(data: InvoiceExtraction, context: RuleContext): ValidationResult {
  const net = data.net_amount.value;
  const rate = data.vat_rate.value;
  const vat = data.vat_amount.value;
  const total = data.total_amount.value;
  const iban = data.iban.value;
  const uid = data.supplier_vat_id.value;
  const invoiceDate = data.invoice_date.value;
  const dueDate = data.due_date.value;

  const missing = REQUIRED_FIELDS.find((key) => data[key].value === null);
  const doubtful = doubtfulFields(data, context.minConfidence)[0];

  const rules: RuleResult[] = [
    missing ? fail("required_fields", missing) : ok("required_fields"),
    rate === null ? fail("vat_rate", "vat_rate") : ok("vat_rate"),
    net === null || rate === null || vat === null || !vatMatches(net, rate, vat) ? fail("vat_amount", "vat_amount") : ok("vat_amount"),
    net === null || vat === null || total === null || !amountsMatch(total, net + vat) ? fail("total_amount", "total_amount") : ok("total_amount"),
    iban === null ? warn("iban_checksum", "iban") : isValidIban(iban) ? ok("iban_checksum") : fail("iban_checksum", "iban"),
    iban !== null && isValidIban(iban) && isQrIban(iban) ? warn("iban_qr", "iban") : ok("iban_qr"),
    uid === null ? warn("uid_checksum", "supplier_vat_id") : isValidUid(uid) ? ok("uid_checksum") : fail("uid_checksum", "supplier_vat_id"),
    invoiceDate !== null && invoiceDate > context.today
      ? warn("dates", "invoice_date")
      : invoiceDate !== null && dueDate !== null && dueDate < invoiceDate
        ? warn("dates", "due_date")
        : ok("dates"),
    context.duplicate ? fail("duplicate", null) : ok("duplicate"),
    context.ibanChanged ? fail("iban_changed", "iban") : ok("iban_changed"),
    doubtful ? warn("low_confidence", doubtful) : ok("low_confidence"),
  ];

  return {
    schema_version: VALIDATION_SCHEMA_VERSION,
    auto_approvable: rules.every((rule) => rule.status === "ok"),
    rules,
  };
}
