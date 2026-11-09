// © 2026 VIDAL ECOSYSTEM
// Mensajes claros por regla (REQ-B5-02). Sin valores del documento: el revisor los ve en el formulario.
import type { RuleResult } from "@/lib/validation/schema";

const MESSAGES: Record<RuleResult["code"], { warn: string; fail: string }> = {
  required_fields: { warn: "Falta un dato obligatorio.", fail: "Falta un dato obligatorio: proveedor, número, fecha, total o moneda." },
  vat_rate: { warn: "Revisa el tipo de IVA.", fail: "El tipo de IVA no es suizo (8,1 %, 2,6 %, 3,8 % o 0 %) o no se ha leído." },
  vat_amount: { warn: "Revisa el importe del IVA.", fail: "El IVA no cuadra con el neto y el tipo (margen de 0,05)." },
  total_amount: { warn: "Revisa el total.", fail: "El total no es neto más IVA (margen de 0,05)." },
  iban_checksum: { warn: "La factura no trae IBAN. Comprueba cómo se paga.", fail: "El IBAN no es válido: su dígito de control o su longitud no cuadran." },
  iban_qr: { warn: "Es un IBAN QR: el pago necesita la referencia QR de la factura.", fail: "Revisa el IBAN QR." },
  uid_checksum: { warn: "La factura no trae número CHE. Puede ser un proveedor extranjero.", fail: "El número CHE no es válido: su dígito de control no cuadra." },
  dates: { warn: "Revisa las fechas: la factura es futura o vence antes de emitirse.", fail: "Las fechas no son coherentes." },
  duplicate: { warn: "Puede ser un duplicado.", fail: "Esta factura ya se recibió en este espacio: mismo archivo o mismo proveedor y número." },
  iban_changed: {
    warn: "El IBAN ha cambiado respecto a facturas anteriores.",
    fail: "El IBAN es distinto del de la última factura de este proveedor. Confírmalo con el proveedor antes de aprobar.",
  },
  low_confidence: { warn: "La IA no está segura de algún campo. Compruébalo con el PDF.", fail: "La IA no está segura de algún campo." },
};

export function ruleMessage(rule: RuleResult): string {
  return rule.status === "ok" ? "" : MESSAGES[rule.code][rule.status];
}
