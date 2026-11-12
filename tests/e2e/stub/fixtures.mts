// © 2026 VIDAL ECOSYSTEM
// Datos de prueba del E2E (spec 005, T7). No hay nada real aquí: ni cuentas, ni claves, ni
// documentos de clientes. Todo vive en memoria del doble de Supabase y se rehace en cada test.
//
// Importante: este archivo no importa nada de la aplicación. Lo carga Node directamente
// (el doble corre en su propio proceso), así que solo usa rutas relativas y tipos propios.
// `tests/e2e/datos.spec.ts` comprueba que estos datos encajan en los esquemas Zod de verdad.

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Row = { [key: string]: Json };

export const TABLES = [
  "workspaces",
  "memberships",
  "documents",
  "executions",
  "execution_steps",
  "sources",
  "invitations",
  "audit_log",
  "jobs",
] as const;
export type TableName = (typeof TABLES)[number];
export type Db = Record<TableName, Row[]>;

/** Mismo orden y mismos códigos que `RULE_CODES` de `lib/validation/schema.ts`. */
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
export type RuleCode = (typeof RULE_CODES)[number];
export type RuleStatus = "ok" | "warn" | "fail";

/** Credenciales del doble: no existen en ningún Supabase. */
export const STUB_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "revisora@flowpilot.test",
  password: "clave-de-prueba-e2e",
} as const;

export const STUB_WORKSPACE = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Alpenlogik AG",
  /** Español: así las aserciones se leen y el idioma no depende del navegador. */
  locale: "es",
} as const;

export const DOC = {
  /** Total mal sumado (1080 ≠ 1000 + 81) y cambio de IBAN: se corrige, se confirma y se aprueba. */
  corregir: "33333333-3333-4333-8333-333333333333",
  /** Duplicado: se rechaza con motivo. */
  duplicado: "44444444-4444-4444-8444-444444444444",
  /** Todas las reglas en `ok`: aparece como «Listo para aprobar». */
  listo: "55555555-5555-4555-8555-555555555555",
  /** Documento de la ejecución fallida que se reintenta. */
  fallido: "66666666-6666-4666-8666-666666666666",
} as const;

export const EXECUTION = {
  corregir: "a1111111-1111-4111-8111-111111111111",
  duplicado: "a2222222-2222-4222-8222-222222222222",
  listo: "a3333333-3333-4333-8333-333333333333",
  fallido: "a4444444-4444-4444-8444-444444444444",
} as const;

export const SOURCE_ID = "b1111111-1111-4111-8111-111111111111";

/** El PDF que sirve el doble de Storage para los cuatro documentos. */
export const PDF_FIXTURE = "../../contract/fixtures/factura-chf.pdf";

type FieldValue = string | number | null;

function field(value: FieldValue, confidence: number): Row {
  return { value, confidence };
}

/** Las 11 reglas en el orden real; lo que no se nombre queda en `ok`. */
export function rules(overrides: Partial<Record<RuleCode, RuleStatus>>): Row {
  return {
    schema_version: 1,
    auto_approvable: RULE_CODES.every((code) => (overrides[code] ?? "ok") === "ok"),
    rules: RULE_CODES.map((code) => ({ code, status: overrides[code] ?? "ok", field: null })),
  };
}

type InvoiceInput = {
  supplier_name: FieldValue;
  supplier_vat_id: FieldValue;
  invoice_number: FieldValue;
  invoice_date: FieldValue;
  due_date: FieldValue;
  currency: FieldValue;
  net_amount: FieldValue;
  vat_rate: FieldValue;
  vat_amount: FieldValue;
  total_amount: FieldValue;
  iban: FieldValue;
  /** Confianza del proveedor y de las líneas: por debajo de 0,8 marca el campo como dudoso. */
  weak: number;
};

/** Borrador tal y como lo escribe el proveedor `local` (ADR-0012): campos con confianza. */
function extraction(input: InvoiceInput): Row {
  return {
    provider: "local",
    model: "local-rules-v1",
    schema_version: 1,
    supplier_name: field(input.supplier_name, input.weak),
    supplier_vat_id: field(input.supplier_vat_id, 0.9),
    invoice_number: field(input.invoice_number, 0.95),
    invoice_date: field(input.invoice_date, 0.95),
    due_date: field(input.due_date, 0.95),
    currency: field(input.currency, 0.95),
    net_amount: field(input.net_amount, input.weak),
    vat_rate: field(input.vat_rate, 0.95),
    vat_amount: field(input.vat_amount, 0.95),
    total_amount: field(input.total_amount, 0.95),
    iban: field(input.iban, 0.9),
    lines: { value: [{ description: "Wartung Server", quantity: null, amount: input.net_amount }], confidence: input.weak },
  };
}

function document(input: {
  id: string;
  name: string;
  status: string;
  extracted: Row | null;
  validation: Row | null;
  confidence: number | null;
  created_at: string;
  reviewed_at?: string | null;
}): Row {
  return {
    id: input.id,
    workspace_id: STUB_WORKSPACE.id,
    source_id: null,
    original_name: input.name,
    storage_path: `${STUB_WORKSPACE.id}/${input.id}.pdf`,
    mime_type: "application/pdf",
    size_bytes: 24_576,
    sha256: input.id.replaceAll("-", "").repeat(2).slice(0, 64),
    status: input.status,
    extracted: input.extracted,
    reviewed: null,
    reviewed_by: null,
    reviewed_at: input.reviewed_at ?? null,
    review_version: 0,
    exported_at: null,
    validation: input.validation,
    confidence: input.confidence,
    category: null,
    purged_at: null,
    storage_purged_at: null,
    created_at: input.created_at,
    updated_at: input.created_at,
  };
}

function execution(input: { id: string; documentId: string; status: string; attempt: number; lastError: string | null; created_at: string }): Row {
  const finished = input.status === "en_cola" ? null : input.created_at;
  return {
    id: input.id,
    workspace_id: STUB_WORKSPACE.id,
    document_id: input.documentId,
    status: input.status,
    attempt: input.attempt,
    last_error: input.lastError,
    started_at: input.status === "en_cola" ? null : input.created_at,
    finished_at: finished,
    created_at: input.created_at,
    updated_at: input.created_at,
  };
}

let stepId = 0;
function step(executionId: string, name: string, status: string, errorCode: string | null, durationMs: number): Row {
  stepId += 1;
  return {
    id: stepId,
    execution_id: executionId,
    workspace_id: STUB_WORKSPACE.id,
    attempt: 1,
    step: name,
    status,
    duration_ms: durationMs,
    error_code: errorCode,
    created_at: "2026-11-11T08:00:00.000Z",
  };
}

/**
 * Contexto de validación por documento (lo que en Zúrich calcula `validation_context`).
 * El servicio de revisión lo vuelve a pedir cada vez que se guarda, así que de aquí salen
 * los `fail` que no dependen de los datos: duplicado y cambio de IBAN.
 */
export const VALIDATION_CONTEXT: Record<string, { duplicate: boolean; iban_changed: boolean }> = {
  [DOC.corregir]: { duplicate: false, iban_changed: true },
  [DOC.duplicado]: { duplicate: true, iban_changed: false },
  [DOC.listo]: { duplicate: false, iban_changed: false },
  [DOC.fallido]: { duplicate: false, iban_changed: false },
};

/**
 * Propuestas de categoría de B11 (`suggest_category`). Solo el documento «limpio» recibe
 * propuestas: así el test del orden de tabulación del detalle es determinista (sin el bloque
 * de propuestas, que aparece de forma asíncrona) y aun así se prueba la cara con propuestas.
 */
export const CATEGORY_PROPOSALS: Record<string, { category: string; score: number; source: "proveedor" | "similitud" }[]> = {
  [DOC.listo]: [
    { category: "Unterhalt Liegenschaft", score: 1, source: "proveedor" },
    { category: "Fahrzeugkosten", score: 0.87, source: "similitud" },
  ],
};

/** Estado inicial completo. Se vuelve a construir en cada test: nada se arrastra entre casos. */
export function seed(): Db {
  stepId = 0;
  return {
    workspaces: [
      {
        id: STUB_WORKSPACE.id,
        name: STUB_WORKSPACE.name,
        locale: STUB_WORKSPACE.locale,
        retention_days: 90,
        ai_external_consent_at: "2026-11-02T09:00:00.000Z",
        created_at: "2026-11-01T09:00:00.000Z",
        updated_at: "2026-11-01T09:00:00.000Z",
      },
    ],
    memberships: [
      {
        workspace_id: STUB_WORKSPACE.id,
        user_id: STUB_USER.id,
        role: "owner",
        created_at: "2026-11-01T09:00:00.000Z",
      },
    ],
    documents: [
      document({
        id: DOC.corregir,
        name: "factura-wartung.pdf",
        status: "revision",
        extracted: extraction({
          supplier_name: "Muster Lieferant AG",
          supplier_vat_id: "CHE-109.322.551 MWST",
          invoice_number: "2026-0042",
          invoice_date: "2026-11-03",
          due_date: "2026-12-03",
          currency: "CHF",
          net_amount: 1000,
          vat_rate: 8.1,
          vat_amount: 81,
          // Mal a propósito: 1000 + 81 = 1081. Es lo que corrige el test.
          total_amount: 1080,
          iban: "CH9300762011623852957",
          weak: 0.6,
        }),
        validation: rules({ total_amount: "fail", iban_changed: "fail", low_confidence: "warn" }),
        confidence: 0.6,
        created_at: "2026-11-11T08:00:00.000Z",
      }),
      document({
        id: DOC.duplicado,
        name: "factura-repetida.pdf",
        status: "revision",
        extracted: extraction({
          supplier_name: "Muster Lieferant AG",
          supplier_vat_id: "CHE-109.322.551 MWST",
          invoice_number: "2026-0042",
          invoice_date: "2026-11-03",
          due_date: "2026-12-03",
          currency: "CHF",
          net_amount: 1000,
          vat_rate: 8.1,
          vat_amount: 81,
          total_amount: 1081,
          iban: "CH9300762011623852957",
          weak: 0.9,
        }),
        validation: rules({ duplicate: "fail" }),
        confidence: 0.9,
        created_at: "2026-11-11T09:00:00.000Z",
      }),
      document({
        id: DOC.listo,
        name: "factura-limpia.pdf",
        status: "revision",
        extracted: extraction({
          supplier_name: "Bergbahn Service GmbH",
          supplier_vat_id: "CHE-109.322.551 MWST",
          invoice_number: "RE-2026-118",
          invoice_date: "2026-11-05",
          due_date: "2026-12-05",
          currency: "CHF",
          net_amount: 450,
          vat_rate: 8.1,
          vat_amount: 36.45,
          total_amount: 486.45,
          iban: "CH5604835012345678009",
          weak: 0.9,
        }),
        validation: rules({}),
        confidence: 0.9,
        created_at: "2026-11-11T10:00:00.000Z",
      }),
      document({
        id: DOC.fallido,
        name: "factura-escaneada.pdf",
        status: "recibido",
        extracted: null,
        validation: null,
        confidence: null,
        created_at: "2026-11-11T11:00:00.000Z",
      }),
    ],
    executions: [
      execution({ id: EXECUTION.corregir, documentId: DOC.corregir, status: "completado", attempt: 1, lastError: null, created_at: "2026-11-11T08:00:00.000Z" }),
      execution({ id: EXECUTION.duplicado, documentId: DOC.duplicado, status: "completado", attempt: 1, lastError: null, created_at: "2026-11-11T09:00:00.000Z" }),
      execution({ id: EXECUTION.listo, documentId: DOC.listo, status: "completado", attempt: 1, lastError: null, created_at: "2026-11-11T10:00:00.000Z" }),
      execution({ id: EXECUTION.fallido, documentId: DOC.fallido, status: "fallido", attempt: 3, lastError: "extract_failed", created_at: "2026-11-11T11:00:00.000Z" }),
    ],
    execution_steps: [
      step(EXECUTION.corregir, "extract", "ok", null, 1_200),
      step(EXECUTION.corregir, "validate", "ok", null, 90),
      step(EXECUTION.duplicado, "extract", "ok", null, 1_100),
      step(EXECUTION.duplicado, "validate", "ok", null, 80),
      step(EXECUTION.listo, "extract", "ok", null, 1_000),
      step(EXECUTION.listo, "validate", "ok", null, 70),
      step(EXECUTION.fallido, "extract", "error", "extract_failed", 2_400),
    ],
    sources: [
      {
        id: SOURCE_ID,
        workspace_id: STUB_WORKSPACE.id,
        name: "Buzón de contabilidad",
        active: true,
        last_used_at: "2026-11-11T07:30:00.000Z",
        created_at: "2026-11-01T10:00:00.000Z",
        updated_at: "2026-11-11T07:30:00.000Z",
      },
    ],
    invitations: [],
    audit_log: [
      {
        id: 1,
        workspace_id: STUB_WORKSPACE.id,
        actor_id: STUB_USER.id,
        action: "workspace.created",
        target_type: "workspace",
        target_id: STUB_WORKSPACE.id,
        details: {},
        created_at: "2026-11-01T09:00:00.000Z",
      },
    ],
    jobs: [],
  };
}
