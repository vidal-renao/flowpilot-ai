// © 2026 VIDAL ECOSYSTEM
// Proveedor `local` (B6, ADR-0012 decisión 1): lee el texto del PDF y extrae los campos con reglas
// deterministas. Sin red, sin claves, sin coste y sin OCR; nada sale de Suiza, así que queda fuera
// del consentimiento nDSG. El adaptador no cambia: enchufar OpenAI será cambiar `AI_PROVIDER`.
//
// Reglas de confianza (constitución §4.1 y §4.2):
//   · alta   — el campo aparece junto a su etiqueta y pasa su patrón;
//   · media  — se dedujo por posición o por aritmética;
//   · 0      — no se encontró: el valor es null y el documento acaba en la bandeja de revisión.
// Nunca se inventa un valor y nunca se pisa un valor leído con uno derivado.
//
// nDSG (constitución §5.4): aquí no se registra texto del documento, solo códigos.
import { invoiceExtraction, type InvoiceExtraction } from "@/lib/ai/schema";
import { pdfTextLines } from "@/lib/ai/providers/pdf-text";
import type { AiProvider } from "@/lib/ai/types";

export const LOCAL_MODEL = "local-rules-v1";

export const CONFIDENCE = {
  /** Etiqueta reconocida + patrón válido. */
  label: 0.95,
  /** Patrón que se identifica solo (CHE, IBAN, moneda junto a un importe). */
  pattern: 0.9,
  /** Deducido por posición en el documento. */
  position: 0.6,
  /** Deducido por aritmética a partir de otros campos. */
  derived: 0.6,
  /** No se encontró. */
  none: 0,
} as const;

type Line = NonNullable<InvoiceExtraction["lines"]["value"]>[number];
type Field<T> = { value: T | null; confidence: number };

const none = <T>(): Field<T> => ({ value: null, confidence: CONFIDENCE.none });
const at = <T>(value: T, confidence: number): Field<T> => ({ value, confidence });

const round2 = (value: number) => Math.round(value * 100) / 100;
const isMoney = (value: number) => Number.isFinite(value) && value >= 0 && value <= 100_000_000 && round2(value) === value;

/** Tipos de IVA suizos vigentes (REQ-B4): normal, reducido, alojamiento y exento. */
const VAT_RATES = [8.1, 2.6, 3.8, 0] as const;
type VatRate = (typeof VAT_RATES)[number];

const CURRENCIES = ["CHF", "EUR"] as const;
type Currency = (typeof CURRENCIES)[number];

// ---------------------------------------------------------------- números y fechas

/**
 * Número completo en formato suizo, alemán o inglés: `1'081.00`, `1.081,00`, `1 081,00`,
 * `1,081.00`, `1081.00`. Devuelve null si la cadena no es un número entero: no adivina.
 */
export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[\s'’´  ]/g, "");
  if (!/^\d+(?:[.,]\d+)*$/.test(cleaned)) return null;

  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  let decimalAt = -1;
  if (lastDot >= 0 && lastComma >= 0) {
    // Con los dos separadores, el último es el decimal y el otro agrupa los miles.
    decimalAt = Math.max(lastDot, lastComma);
  } else {
    const only = Math.max(lastDot, lastComma);
    if (only >= 0) {
      const separator = cleaned.charAt(only);
      const occurrences = cleaned.split(separator).length - 1;
      // Tres dígitos detrás y un único separador: son miles (`1.081`), no decimales.
      if (occurrences === 1 && cleaned.length - only - 1 !== 3) decimalAt = only;
    }
  }

  const integer = decimalAt >= 0 ? cleaned.slice(0, decimalAt) : cleaned;
  const decimals = decimalAt >= 0 ? cleaned.slice(decimalAt + 1) : "";
  if (!/^\d+$/.test(integer) && !/^\d{1,3}(?:[.,]\d{3})+$/.test(integer)) return null;
  if (decimals !== "" && !/^\d+$/.test(decimals)) return null;

  const value = Number(`${integer.replace(/[.,]/g, "")}.${decimals === "" ? "0" : decimals}`);
  return Number.isFinite(value) ? value : null;
}

/** Fecha en `DD.MM.YYYY`, `DD/MM/YYYY` o `YYYY-MM-DD`, normalizada a ISO. Valida el calendario. */
export function parseIsoDate(raw: string): string | null {
  const text = raw.trim();
  const dmy = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const parts = dmy ? [dmy[3], dmy[2], dmy[1]] : ymd ? [ymd[1], ymd[2], ymd[3]] : null;
  if (!parts) return null;
  const [rawYear, rawMonth, rawDay] = parts;
  if (rawYear === undefined || rawMonth === undefined || rawDay === undefined) return null;

  const year = Number(rawYear);
  const month = Number(rawMonth);
  const day = Number(rawDay);
  if (year < 1900 || year > 2999) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/** Cualquier número con formato de importe dentro de un texto. */
const NUMBER_TOKEN = /\d{1,3}(?:[ '’.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;
const DATE_TOKEN = /\d{1,2}[./]\d{1,2}[./]\d{4}|\d{4}-\d{1,2}-\d{1,2}/g;
const CURRENCY_TOKEN = /CHF|EUR|€/gi;
/** Sin `g`: `test` sobre una expresión global lleva estado entre llamadas. */
const HAS_CURRENCY = /CHF|EUR|€/i;

function firstDate(text: string): string | null {
  for (const match of text.matchAll(DATE_TOKEN)) {
    const parsed = parseIsoDate(match[0]);
    if (parsed !== null) return parsed;
  }
  return null;
}

type Found = { value: number; index: number; length: number };

/** Importe dentro de un texto. Prioridad: junto a la moneda, con dos decimales, y por último suelto. */
function findAmount(text: string): Found | null {
  const candidates = [...text.matchAll(NUMBER_TOKEN)].flatMap((match) => {
    const index = match.index;
    if (index === undefined) return [];
    const value = parseAmount(match[0]);
    if (value === null || !isMoney(value)) return [];
    const before = text.slice(0, index);
    const after = text.slice(index + match[0].length);
    // Un porcentaje no es un importe: `MWST 8.1% CHF 81.00`.
    if (/^\s*%/.test(after)) return [];
    const nextToCurrency = /(?:CHF|EUR|€)\s*$/i.test(before) || /^\s*(?:CHF|EUR|€)/i.test(after);
    return [{ value, index, length: match[0].length, nextToCurrency, hasCents: /[.,]\d{2}$/.test(match[0]) }];
  });
  return (
    candidates.find((candidate) => candidate.nextToCurrency) ??
    candidates.find((candidate) => candidate.hasCents) ??
    candidates.at(-1) ??
    null
  );
}

// ---------------------------------------------------------------- patrones suizos

const VAT_ID = /CHE[-–\s]?(\d{3})[.\s]?(\d{3})[.\s]?(\d{3})(?:\s*(MWST|TVA|IVA))?/i;

/** Número de IVA suizo normalizado a `CHE-123.456.789 MWST`. */
export function findVatId(text: string): string | null {
  const match = VAT_ID.exec(text);
  if (!match) return null;
  const [, first, second, third, suffix] = match;
  if (first === undefined || second === undefined || third === undefined) return null;
  const base = `CHE-${first}.${second}.${third}`;
  return suffix === undefined ? base : `${base} ${suffix.toUpperCase()}`;
}

// Sin `i`: un IBAN se imprime en mayúsculas, y así una palabra en minúsculas detrás no se cuela.
const IBAN_CANDIDATE = /[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){10,40}/g;

/** Dígito de control ISO 7064 mod 97-10. Un IBAN que no lo cumple es una lectura fallida. */
function ibanChecksumOk(iban: string): boolean {
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let remainder = 0;
  for (const character of rearranged) {
    const code = character.charCodeAt(0);
    const digits = code >= 65 && code <= 90 ? String(code - 55) : character;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/**
 * IBAN del texto, sin espacios. Solo se devuelve si el dígito de control cuadra: un IBAN que no lo
 * cumple se descarta en vez de arriesgar un número de cuenta equivocado.
 * El IBAN se imprime en grupos de cuatro, así que se van soltando grupos por la derecha: eso
 * recorta una palabra en mayúsculas que venga pegada detrás sin inventar dígitos.
 */
export function findIban(text: string): string | null {
  for (const match of text.matchAll(IBAN_CANDIDATE)) {
    const groups = match[0].split(" ");
    for (let last = groups.length; last > 0; last -= 1) {
      const candidate = groups.slice(0, last).join("");
      if (candidate.length < 15 || candidate.length > 34) continue;
      if (!/^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/.test(candidate)) continue;
      if (ibanChecksumOk(candidate)) return candidate;
    }
  }
  return null;
}

// ---------------------------------------------------------------- etiquetas (DE / FR / EN / ES)

const LABELS = {
  invoice_number: [
    "rechnungsnummer",
    "rechnung nr",
    "beleg nr",
    "belegnummer",
    "numéro de facture",
    "numero de facture",
    "facture no",
    "facture n°",
    "invoice number",
    "invoice no",
    "invoice",
    "rechnung",
    "facture",
    "factura",
  ],
  invoice_date: ["rechnungsdatum", "date de facture", "invoice date", "fecha de factura", "datum", "date", "fecha"],
  due_date: [
    "date d'échéance",
    "zahlungsziel",
    "zahlbar bis",
    "fälligkeitsdatum",
    "fällig am",
    "fälligkeit",
    "échéance",
    "echeance",
    "due date",
    "payable until",
    "vencimiento",
    "due",
  ],
  net_amount: [
    "nettobetrag",
    "zwischensumme",
    "base imponible",
    "montant ht",
    "total ht",
    "net amount",
    "subtotal",
    "netto",
    "net",
  ],
  vat_amount: ["mwst-betrag", "mehrwertsteuer", "mwst", "ust", "tva", "vat", "iva"],
  total_amount: [
    "rechnungsbetrag",
    "gesamtbetrag",
    "gesamttotal",
    "gesamtsumme",
    "montant total",
    "importe total",
    "amount due",
    "grand total",
    "total ttc",
    "endbetrag",
    "zu zahlen",
    "total",
    "summe",
  ],
} as const;

type LabelledField = keyof typeof LABELS;
const LABELLED_FIELDS = Object.keys(LABELS) as LabelledField[];

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `(^|no alfanumérico) etiqueta (no alfanumérico)`: «Nettoyage» no puede valer como «net». */
const LABEL_PATTERNS: readonly { field: LabelledField; label: string; pattern: RegExp }[] = LABELLED_FIELDS.flatMap(
  (field) =>
    LABELS[field].map((label) => ({
      field,
      label,
      pattern: new RegExp(`(^|[^A-Za-z0-9])(${escapeRegex(label)})(?![A-Za-z0-9])`, "i"),
    })),
);

type Hit = { field: LabelledField; start: number; end: number };

/** Etiquetas presentes en una línea. Una etiqueta contenida en otra más larga se descarta. */
function labelHits(line: string): Hit[] {
  const raw: Hit[] = [];
  for (const { field, label, pattern } of LABEL_PATTERNS) {
    const match = pattern.exec(line);
    const index = match?.index;
    if (!match || index === undefined) continue;
    const start = index + (match[1]?.length ?? 0);
    raw.push({ field, start, end: start + label.length });
  }
  const kept = raw.filter(
    (hit) => !raw.some((other) => other !== hit && other.start <= hit.start && other.end >= hit.end && other.end - other.start > hit.end - hit.start),
  );
  return kept.sort((a, b) => a.start - b.start);
}

/** Texto que sigue a cada etiqueta del campo, hasta la etiqueta siguiente de la línea. */
function windowsFor(line: string, field: LabelledField): string[] {
  const hits = labelHits(line);
  return hits
    .filter((hit) => hit.field === field)
    .map((hit) => {
      const next = hits.find((other) => other.start >= hit.end);
      return line.slice(hit.end, next ? next.start : line.length);
    });
}

function readLabelled<T>(lines: readonly string[], field: LabelledField, read: (window: string) => T | null): Field<T> {
  for (const line of lines) {
    for (const window of windowsFor(line, field)) {
      const value = read(window);
      if (value !== null) return at(value, CONFIDENCE.label);
    }
  }
  return none<T>();
}

// ---------------------------------------------------------------- campos

/** Referencia tras una etiqueta: salta separadores y palabras como «Nr.» o «no». */
function referenceIn(window: string): string | null {
  const cleaned = window
    .replace(/^[\s:.,#/\-–]+/, "")
    .replace(/^(?:nr|no|n°|num|núm|numero|number)(?![A-Za-z0-9])\.?[\s:.#/\-–]*/i, "");
  const match = /^[A-Za-z0-9][A-Za-z0-9/._-]{0,63}/.exec(cleaned);
  const value = match?.[0]?.replace(/[.,;:]+$/, "");
  if (value === undefined || value === "") return null;
  // Una fecha o un código de moneda no son un número de factura.
  if (parseIsoDate(value) !== null) return null;
  if (CURRENCIES.some((currency) => currency === value.toUpperCase())) return null;
  return value;
}

function amountIn(window: string): number | null {
  return findAmount(window)?.value ?? null;
}

function readCurrency(lines: readonly string[]): Field<Currency> {
  const counts = new Map<Currency, number>();
  let nextToAmount = false;
  for (const line of lines) {
    for (const match of line.matchAll(CURRENCY_TOKEN)) {
      const token = match[0].toUpperCase();
      const currency: Currency = token === "EUR" || token === "€" ? "EUR" : "CHF";
      counts.set(currency, (counts.get(currency) ?? 0) + 1);
    }
    if (/(?:CHF|EUR|€)\s*\d|\d\s*(?:CHF|EUR|€)/i.test(line)) nextToAmount = true;
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return none<Currency>();
  return at(best[0], nextToAmount ? CONFIDENCE.label : CONFIDENCE.pattern);
}

const asRate = (value: number): VatRate | null => VAT_RATES.find((rate) => Math.abs(rate - value) < 0.001) ?? null;

/** Tipo de IVA escrito como porcentaje. Alta confianza si está en una línea con etiqueta de IVA. */
function readVatRate(lines: readonly string[]): Field<VatRate> {
  for (const line of lines) {
    for (const match of line.matchAll(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/g)) {
      const raw = match[1];
      if (raw === undefined) continue;
      const parsed = parseAmount(raw);
      const rate = parsed === null ? null : asRate(parsed);
      if (rate === null) continue;
      const labelled = labelHits(line).some((hit) => hit.field === "vat_amount");
      return at(rate, labelled ? CONFIDENCE.label : CONFIDENCE.pattern);
    }
  }
  return none<VatRate>();
}

const QUANTITY = /^(\d{1,6}(?:[.,]\d{1,3})?)\s*(?:x|stk|stück|stueck|st|pcs|pce|pces|unid|unidades)(?![A-Za-z0-9])\.?\s+(.+)$/i;

/** Líneas de detalle: descripción + importe, saltando todo lo que lleve etiqueta o patrón propio. */
function readLines(lines: readonly string[]): Field<Line[]> {
  const items: Line[] = [];
  for (const line of lines) {
    if (items.length >= 50) break;
    if (labelHits(line).length > 0) continue;
    if (line.includes("%") || findVatId(line) !== null || findIban(line) !== null || firstDate(line) !== null) continue;

    const found = findAmount(line);
    // Sin céntimos y sin moneda al lado no es un importe de línea, es cualquier número.
    if (!found || !(/[.,]\d{2}$/.test(line.slice(found.index, found.index + found.length)) || HAS_CURRENCY.test(line))) continue;

    const description = line
      .slice(0, found.index)
      .replace(/(?:CHF|EUR|€)\s*$/i, "")
      .replace(/[\s:.,;]+$/, "")
      .trim();
    if (description === "" || description.length > 200 || !/[A-Za-zÀ-ÿ]{2}/.test(description)) continue;

    const quantified = QUANTITY.exec(description);
    const rawQuantity = quantified?.[1];
    const rest = quantified?.[2];
    const quantity = rawQuantity === undefined ? null : parseAmount(rawQuantity);
    items.push({
      description: rest !== undefined && quantity !== null ? rest.trim() : description,
      quantity,
      amount: found.value,
    });
  }
  return items.length === 0 ? none<Line[]>() : at(items, CONFIDENCE.position);
}

/** Nombre del proveedor: primera línea del documento que no es dato ni etiqueta. Por posición. */
function readSupplierName(lines: readonly string[]): Field<string> {
  for (const line of lines) {
    if (line.length < 3 || line.length > 200) continue;
    if (!/[A-Za-zÀ-ÿ]{2}/.test(line)) continue;
    if (labelHits(line).length > 0) continue;
    if (findVatId(line) !== null || findIban(line) !== null || firstDate(line) !== null) continue;
    if (findAmount(line) !== null) continue;
    return at(line, CONFIDENCE.position);
  }
  return none<string>();
}

// ---------------------------------------------------------------- coherencia aritmética

/**
 * Con dos de los tres importes se deriva el tercero, siempre con confianza media.
 * Un valor leído no se toca nunca.
 */
function completeAmounts(data: {
  net_amount: Field<number>;
  vat_amount: Field<number>;
  total_amount: Field<number>;
}): void {
  const { net_amount: net, vat_amount: vat, total_amount: total } = data;
  const derive = (value: number): Field<number> | null => (isMoney(round2(value)) ? at(round2(value), CONFIDENCE.derived) : null);

  if (net.value === null && vat.value !== null && total.value !== null) {
    data.net_amount = derive(total.value - vat.value) ?? net;
  } else if (vat.value === null && net.value !== null && total.value !== null) {
    data.vat_amount = derive(total.value - net.value) ?? vat;
  } else if (total.value === null && net.value !== null && vat.value !== null) {
    data.total_amount = derive(net.value + vat.value) ?? total;
  }
}

/** Tipo de IVA derivado del neto y del impuesto, solo si cae en un tipo suizo existente. */
function completeVatRate(net: Field<number>, vat: Field<number>): Field<VatRate> {
  if (net.value === null || vat.value === null || net.value <= 0) return none<VatRate>();
  const candidate = (vat.value / net.value) * 100;
  const rate = VAT_RATES.find((allowed) => Math.abs(allowed - candidate) <= 0.05);
  return rate === undefined ? none<VatRate>() : at(rate, CONFIDENCE.derived);
}

// ---------------------------------------------------------------- extracción

function emptyExtraction(): InvoiceExtraction {
  return {
    supplier_name: none<string>(),
    supplier_vat_id: none<string>(),
    invoice_number: none<string>(),
    invoice_date: none<string>(),
    due_date: none<string>(),
    currency: none<Currency>(),
    net_amount: none<number>(),
    vat_rate: none<VatRate>(),
    vat_amount: none<number>(),
    total_amount: none<number>(),
    iban: none<string>(),
    lines: none<Line[]>(),
  };
}

/**
 * Extrae la factura del texto ya en líneas. Siempre devuelve una salida que cumple
 * `invoiceExtraction`: si algo no encajara, devuelve todos los campos a null en vez de inventar.
 */
export function extractFromLines(lines: readonly string[]): InvoiceExtraction {
  if (lines.length === 0) return emptyExtraction();
  const text = lines.join("\n");

  const vatId = findVatId(text);
  const iban = findIban(text);
  const data: InvoiceExtraction = {
    supplier_name: readSupplierName(lines),
    supplier_vat_id: vatId === null ? none<string>() : at(vatId, CONFIDENCE.pattern),
    invoice_number: readLabelled(lines, "invoice_number", referenceIn),
    invoice_date: readLabelled(lines, "invoice_date", firstDate),
    due_date: readLabelled(lines, "due_date", firstDate),
    currency: readCurrency(lines),
    net_amount: readLabelled(lines, "net_amount", amountIn),
    vat_rate: readVatRate(lines),
    vat_amount: readLabelled(lines, "vat_amount", amountIn),
    total_amount: readLabelled(lines, "total_amount", amountIn),
    iban: iban === null ? none<string>() : at(iban, CONFIDENCE.pattern),
    lines: readLines(lines),
  };

  completeAmounts(data);
  if (data.vat_rate.value === null) data.vat_rate = completeVatRate(data.net_amount, data.vat_amount);

  const parsed = invoiceExtraction.safeParse(data);
  if (parsed.success) return parsed.data;
  // Nunca se devuelve algo que no cumpla el contrato: a revisión humana sin datos.
  console.error("[local] salida descartada", { code: "schema_mismatch", model: LOCAL_MODEL });
  return emptyExtraction();
}

export const localProvider: AiProvider = {
  name: "local",
  async extractInvoice(pdf) {
    let lines: string[] = [];
    try {
      lines = await pdfTextLines(pdf);
    } catch (error) {
      // PDF ilegible o sin capa de texto: se trata como documento sin texto, sin OCR.
      // Diagnóstico 2026-11-20: solo se registra el motivo técnico (nunca contenido del PDF).
      const detail = error instanceof Error ? { name: error.name, message: error.message } : { name: "unknown", message: String(error) };
      console.error("[local] PDF sin texto legible", { code: "pdf_unreadable", model: LOCAL_MODEL, ...detail });
    }
    return {
      raw: extractFromLines(lines),
      usage: { model: LOCAL_MODEL, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    };
  },
};
