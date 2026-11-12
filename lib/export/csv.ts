// © 2026 VIDAL ECOSYSTEM
// Export CSV de lo aprobado (ADR-0004, ADR-0011 §6). Formato pensado para Excel suizo,
// Abacus y bexio: UTF-8 con BOM, separador `;`, punto decimal y fin de línea CRLF.
import type { InvoiceExtraction } from "@/lib/ai/schema";

export const BOM = "﻿";
export const CSV_CONTENT_TYPE = "text/csv; charset=utf-8";

export const CSV_COLUMNS = [
  "documento_id",
  "archivo",
  "proveedor",
  "che",
  "numero",
  "fecha",
  "vencimiento",
  "moneda",
  "neto",
  "iva_tipo",
  "iva",
  "total",
  "iban",
  "aprobado_el",
  // B11: la categoría contable va al final para no mover las columnas que ya importa alguien.
  "categoria",
] as const;

export type ExportRow = {
  documentId: string;
  fileName: string;
  /** Datos vigentes (corregidos si los hay); null si nunca se extrajo nada. */
  invoice: InvoiceExtraction | null;
  approvedAt: string | null;
  /** Categoría contable que decidió la persona (B11); null si no se puso ninguna. */
  category: string | null;
};

/** Excel ejecuta las celdas que empiezan por estos signos: se antepone un apóstrofo. */
function neutralize(text: string): string {
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = neutralize(typeof value === "number" ? String(value) : value);
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function money(value: number | null): string | null {
  return value === null ? null : value.toFixed(2);
}

function row(r: ExportRow): string {
  const i = r.invoice;
  return [
    r.documentId,
    r.fileName,
    i?.supplier_name.value ?? null,
    i?.supplier_vat_id.value ?? null,
    i?.invoice_number.value ?? null,
    i?.invoice_date.value ?? null,
    i?.due_date.value ?? null,
    i?.currency.value ?? null,
    money(i?.net_amount.value ?? null),
    i?.vat_rate.value ?? null,
    money(i?.vat_amount.value ?? null),
    money(i?.total_amount.value ?? null),
    i?.iban.value ?? null,
    r.approvedAt,
    r.category,
  ]
    .map(cell)
    .join(";");
}

export function buildCsv(rows: ExportRow[]): string {
  return BOM + [CSV_COLUMNS.join(";"), ...rows.map(row)].join("\r\n") + "\r\n";
}

/** `flowpilot-<espacio>-<fecha de Zúrich>.csv`. */
export function csvFileName(workspaceName: string, now: Date): string {
  const slug =
    workspaceName
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "espacio";
  const date = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
  return `flowpilot-${slug}-${date}.csv`;
}
