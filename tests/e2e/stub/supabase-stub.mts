// © 2026 VIDAL ECOSYSTEM
// Doble de Supabase para el E2E (spec 005, T7).
//
// Por qué existe: el proyecto de Zúrich es compartido y está en producción con apps de clientes,
// y no hay credenciales de un usuario de prueba ni stack local de Supabase. Las pantallas de
// revisión son componentes de servidor: el navegador nunca habla con Supabase, así que
// interceptar con `page.route` no serviría (lo comprueba `tests/e2e/aislamiento.spec.ts`).
// Este proceso imita por HTTP el trozo de GoTrue, PostgREST y Storage que usa la aplicación,
// así que el código de producción corre tal cual, sin dobles inyectados y sin red hacia fuera.
//
// No es PostgREST: solo entiende los filtros que usan las pantallas de B5 y no proyecta
// `select` (devuelve la fila entera, que es inofensivo). Las cuatro funciones de la
// migración 0010 sí replican su contrato exacto, incluidos `conflict`,
// `unconfirmed_errors` y los errores 42501, porque de eso vive la spec.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  CATEGORY_PROPOSALS,
  DOC,
  PDF_FIXTURE,
  seed,
  STUB_USER,
  STUB_WORKSPACE,
  TABLES,
  VALIDATION_CONTEXT,
  type Db,
  type Json,
  type Row,
  type TableName,
} from "./fixtures.mts";

export const SERVICE_ROLE_KEY = "sb_secret_doble_e2e_sin_valor_real_0001";
export const PUBLISHABLE_KEY = "sb_publishable_doble_e2e_0001";
const BUCKET = "flowpilot-documents";

type Actor = { kind: "service" } | { kind: "user"; id: string } | { kind: "anon" };

type Reply = { status: number; body: Json | Buffer; headers?: Record<string, string> };

const pgError = (status: number, code: string, message: string): Reply => ({
  status,
  body: { code, message, details: null, hint: null },
});

// ---------------------------------------------------------------- estado

let db: Db = seed();
/** Peticiones que la aplicación ha hecho al doble; sirve para afirmar que nada sale fuera. */
let calls: string[] = [];

function isTable(name: string): name is TableName {
  return (TABLES as readonly string[]).includes(name);
}

function now(): string {
  return new Date().toISOString();
}

function nextAuditId(): number {
  return db.audit_log.reduce((max, row) => (typeof row.id === "number" && row.id > max ? row.id : max), 0) + 1;
}

function audit(actorId: string, workspaceId: string, action: string, targetType: string, targetId: string, details: Row): void {
  db.audit_log.push({
    id: nextAuditId(),
    workspace_id: workspaceId,
    actor_id: actorId,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
    created_at: now(),
  });
}

function roleOf(actorId: string, workspaceId: string): string | null {
  const row = db.memberships.find((m) => m.user_id === actorId && m.workspace_id === workspaceId);
  return typeof row?.role === "string" ? row.role : null;
}

// ---------------------------------------------------------------- JWT de pega

function base64url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

/**
 * Token con la forma que exige `decodeJWT` de auth-js: tres partes en base64url y `HS256`.
 * No está firmado y no hace falta: con un algoritmo simétrico, `getClaims()` valida
 * llamando a `GET /auth/v1/user`, que también responde este doble.
 */
function issueToken(): { token: string; expiresAt: number } {
  const issued = Math.floor(Date.now() / 1000);
  const expiresAt = issued + 3600;
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      sub: STUB_USER.id,
      email: STUB_USER.email,
      aud: "authenticated",
      role: "authenticated",
      iss: "flowpilot-e2e-stub",
      iat: issued,
      exp: expiresAt,
      session_id: "11111111-1111-4111-8111-aaaaaaaaaaaa",
    }),
  );
  return { token: `${header}.${payload}.ZG9ibGUtZTJl`, expiresAt };
}

function userObject(): Row {
  return {
    id: STUB_USER.id,
    aud: "authenticated",
    role: "authenticated",
    email: STUB_USER.email,
    email_confirmed_at: "2026-11-01T09:00:00.000Z",
    phone: "",
    confirmed_at: "2026-11-01T09:00:00.000Z",
    last_sign_in_at: now(),
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    identities: [],
    is_anonymous: false,
    created_at: "2026-11-01T09:00:00.000Z",
    updated_at: now(),
  };
}

function session(): Row {
  const { token, expiresAt } = issueToken();
  return {
    access_token: token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: "doble-e2e-refresh",
    user: userObject(),
  };
}

function actorFrom(request: IncomingMessage): Actor {
  const header = request.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (token === SERVICE_ROLE_KEY) return { kind: "service" };
  if (token === "" || token === PUBLISHABLE_KEY) return { kind: "anon" };
  const parts = token.split(".");
  const payload = parts[1];
  if (parts.length !== 3 || payload === undefined) return { kind: "anon" };
  try {
    const claims: Json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof claims === "object" && claims !== null && !Array.isArray(claims) && typeof claims.sub === "string") {
      return { kind: "user", id: claims.sub };
    }
  } catch {
    return { kind: "anon" };
  }
  return { kind: "anon" };
}

// ---------------------------------------------------------------- consultas

type Filter = { column: string; op: "eq" | "is" | "in"; value: string };

function parseFilters(params: URLSearchParams): Filter[] {
  const reserved = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
  const filters: Filter[] = [];
  for (const [column, raw] of params.entries()) {
    if (reserved.has(column)) continue;
    const dot = raw.indexOf(".");
    if (dot < 0) continue;
    const op = raw.slice(0, dot);
    const value = raw.slice(dot + 1);
    if (op === "eq" || op === "is" || op === "in") filters.push({ column, op, value });
  }
  return filters;
}

function inList(value: string): string[] {
  return value
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .split(",")
    .map((item) => item.replace(/^"|"$/g, ""))
    .filter((item) => item !== "");
}

function matches(row: Row, filter: Filter): boolean {
  const cell = row[filter.column];
  switch (filter.op) {
    case "eq":
      return cell !== null && cell !== undefined && String(cell) === filter.value;
    case "is":
      return filter.value === "null" ? cell === null || cell === undefined : String(cell) === filter.value;
    case "in":
      return cell !== null && cell !== undefined && inList(filter.value).includes(String(cell));
  }
}

function compare(a: Json | undefined, b: Json | undefined): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : 1;
}

function sortRows(rows: Row[], order: string | null): Row[] {
  if (order === null) return rows;
  const sorted = [...rows];
  // `order=created_at.asc` o `order=id.desc`; varias columnas separadas por coma.
  for (const part of order.split(",").reverse()) {
    const [column, direction] = part.split(".");
    if (column === undefined) continue;
    const sign = direction === "desc" ? -1 : 1;
    sorted.sort((left, right) => sign * compare(left[column], right[column]));
  }
  return sorted;
}

/** RLS del doble: sin `service_role` solo se ven las filas de los espacios donde el actor es miembro. */
function visible(table: TableName, rows: Row[], actor: Actor): Row[] {
  if (actor.kind === "service") return rows;
  if (actor.kind === "anon") return [];
  const mine = new Set(db.memberships.filter((m) => m.user_id === actor.id).map((m) => String(m.workspace_id)));
  if (table === "workspaces") return rows.filter((row) => mine.has(String(row.id)));
  if (table === "audit_log") return rows.filter((row) => roleOf(actor.id, String(row.workspace_id)) === "owner");
  return rows.filter((row) => mine.has(String(row.workspace_id)));
}

/** La única relación incrustada que piden las pantallas: `workspaces` → `memberships`. */
function withEmbeds(table: TableName, row: Row): Row {
  if (table !== "workspaces") return row;
  return { ...row, memberships: db.memberships.filter((m) => m.workspace_id === row.id) };
}

function select(table: TableName, params: URLSearchParams, actor: Actor): Reply {
  const filters = parseFilters(params);
  let rows = visible(table, db[table], actor).filter((row) => filters.every((filter) => matches(row, filter)));
  rows = sortRows(rows, params.get("order"));
  const limit = Number(params.get("limit") ?? "");
  if (Number.isInteger(limit) && limit > 0) rows = rows.slice(0, limit);
  return { status: 200, body: rows.map((row) => withEmbeds(table, row)) };
}

// ---------------------------------------------------------------- funciones de la 0010

function asString(value: Json | undefined): string | null {
  return typeof value === "string" ? value : null;
}

function asInteger(value: Json | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function asObject(value: Json | undefined): Row | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
}

function asStringArray(value: Json | undefined): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function failingCodes(validation: Row): string[] {
  const list = validation.rules;
  if (!Array.isArray(list)) return [];
  return list
    .map((rule) => asObject(rule))
    .filter((rule): rule is Row => rule !== null && rule.status === "fail")
    .map((rule) => asString(rule.code))
    .filter((code): code is string => code !== null);
}

function changedFields(reviewed: Row, base: Row): string[] {
  return Object.keys(reviewed)
    .filter((key) => JSON.stringify(reviewed[key]) !== JSON.stringify(base[key]))
    .sort();
}

const APPROVE_REASONS = ["cambio_cuenta_confirmado", "diferencia_aceptada", "no_es_duplicado", "documento_comprobado", "otro"];

function reviewDocument(args: Row, actor: Actor): Reply {
  const actorId = asString(args.p_actor);
  const documentId = asString(args.p_document);
  const version = asInteger(args.p_version);
  const validation = asObject(args.p_validation);
  const reviewed = asObject(args.p_reviewed);
  const confirmed = asStringArray(args.p_confirmed);
  const reason = asString(args.p_reason) ?? "";
  const approve = args.p_approve === true;
  if (actor.kind !== "service") return pgError(404, "PGRST202", "review_document solo para service_role");
  if (actorId === null || documentId === null || version === null || validation === null) {
    return pgError(400, "22023", "Datos de revisión no válidos");
  }
  if (confirmed.length > 0 && !APPROVE_REASONS.includes(reason)) {
    return pgError(400, "22023", "Confirmar un error exige un motivo de la lista");
  }

  const doc = db.documents.find((row) => row.id === documentId);
  if (doc === undefined) return { status: 200, body: "not_found" };
  const workspaceId = String(doc.workspace_id);
  if (roleOf(actorId, workspaceId) === null) return pgError(403, "42501", "Sin permiso para revisar");
  if (doc.status !== "revision" || doc.review_version !== version) return { status: 200, body: "conflict" };

  if (approve) {
    const fails = failingCodes(validation);
    if (fails.some((code) => !confirmed.includes(code))) return { status: 200, body: "unconfirmed_errors" };
  }

  const base = asObject(doc.reviewed) ?? asObject(doc.extracted) ?? {};
  const fields = reviewed === null ? [] : changedFields(reviewed, base);

  doc.reviewed = reviewed ?? doc.reviewed ?? null;
  doc.validation = validation;
  doc.review_version = (asInteger(doc.review_version) ?? 0) + 1;
  doc.reviewed_by = actorId;
  doc.reviewed_at = now();
  doc.updated_at = now();
  if (approve) doc.status = "aprobado";

  if (fields.length > 0) {
    audit(actorId, workspaceId, "document.corrected", "document", documentId, { fields });
  }
  if (approve) {
    audit(actorId, workspaceId, "document.approved", "document", documentId, confirmed.length > 0 ? { confirmed, reason } : { confirmed });
    return { status: 200, body: "approved" };
  }
  return { status: 200, body: "saved" };
}

const REJECT_REASONS = ["duplicado", "datos_incorrectos", "no_es_factura", "fraude_sospechado", "otro"];

function rejectDocument(args: Row, actor: Actor): Reply {
  const actorId = asString(args.p_actor);
  const documentId = asString(args.p_document);
  const version = asInteger(args.p_version);
  const reason = asString(args.p_reason);
  if (actor.kind !== "service") return pgError(404, "PGRST202", "reject_document solo para service_role");
  if (actorId === null || documentId === null || version === null || reason === null || !REJECT_REASONS.includes(reason)) {
    return pgError(400, "22023", "Motivo de rechazo no válido");
  }
  const doc = db.documents.find((row) => row.id === documentId);
  if (doc === undefined) return { status: 200, body: "not_found" };
  const workspaceId = String(doc.workspace_id);
  if (roleOf(actorId, workspaceId) === null) return pgError(403, "42501", "Sin permiso para rechazar");
  if (doc.status !== "revision" || doc.review_version !== version) return { status: 200, body: "conflict" };

  doc.status = "rechazado";
  doc.review_version = (asInteger(doc.review_version) ?? 0) + 1;
  doc.reviewed_by = actorId;
  doc.reviewed_at = now();
  doc.updated_at = now();
  audit(actorId, workspaceId, "document.rejected", "document", documentId, { reason });
  return { status: 200, body: "rejected" };
}

function retryExecution(args: Row, actor: Actor): Reply {
  const actorId = asString(args.p_actor);
  const executionId = asString(args.p_execution);
  if (actor.kind !== "service") return pgError(404, "PGRST202", "retry_execution solo para service_role");
  if (actorId === null || executionId === null) return pgError(400, "22023", "Parámetros no válidos");
  const execution = db.executions.find((row) => row.id === executionId);
  if (execution === undefined) return { status: 200, body: "not_found" };
  const workspaceId = String(execution.workspace_id);
  if (roleOf(actorId, workspaceId) !== "owner") return pgError(403, "42501", "Solo el propietario reintenta");
  if (execution.status !== "fallido") return { status: 200, body: "conflict" };

  // Igual que en la 0010: la fallida se conserva y se crea una ejecución nueva en cola.
  const newId = `a5555555-5555-4555-8555-${String(db.executions.length).padStart(12, "0")}`;
  db.executions.push({
    id: newId,
    workspace_id: workspaceId,
    document_id: execution.document_id ?? null,
    status: "en_cola",
    attempt: 0,
    last_error: null,
    started_at: null,
    finished_at: null,
    created_at: now(),
    updated_at: now(),
  });
  db.jobs.push({ id: newId, execution_id: newId, workspace_id: workspaceId, created_at: now() });
  const doc = db.documents.find((row) => row.id === execution.document_id);
  if (doc !== undefined) doc.status = "recibido";
  audit(actorId, workspaceId, "execution.retried", "execution", executionId, { new_execution: newId });
  return { status: 200, body: newId };
}

function markExported(args: Row, actor: Actor): Reply {
  const actorId = asString(args.p_actor);
  const workspaceId = asString(args.p_workspace);
  const ids = asStringArray(args.p_documents);
  if (actor.kind !== "service") return pgError(404, "PGRST202", "mark_exported solo para service_role");
  if (actorId === null || workspaceId === null) return pgError(400, "22023", "Parámetros no válidos");
  const role = roleOf(actorId, workspaceId);
  if (role !== "owner" && role !== "editor") return pgError(403, "42501", "Sin permiso para exportar");

  let count = 0;
  for (const doc of db.documents) {
    if (doc.workspace_id !== workspaceId || !ids.includes(String(doc.id))) continue;
    if (doc.status !== "aprobado" || doc.exported_at !== null) continue;
    doc.exported_at = now();
    doc.updated_at = now();
    count += 1;
  }
  if (count > 0) audit(actorId, workspaceId, "export.created", "export", workspaceId, { count });
  return { status: 200, body: count };
}

/** `set_category` de la 0011 (B11): la categoría la escribe la persona, nunca la IA. */
function setCategory(args: Row, actor: Actor): Reply {
  const actorId = asString(args.p_actor);
  const documentId = asString(args.p_document);
  const raw = asString(args.p_category) ?? "";
  const category = raw.trim() === "" ? null : raw.trim();
  if (actor.kind !== "service") return pgError(404, "PGRST202", "set_category solo para service_role");
  if (actorId === null || documentId === null) return pgError(400, "22023", "Parámetros no válidos");
  if (category !== null && category.length > 60) return pgError(400, "22023", "Categoría demasiado larga");

  const doc = db.documents.find((row) => row.id === documentId);
  if (doc === undefined) return { status: 200, body: "not_found" };
  const workspaceId = String(doc.workspace_id);
  if (roleOf(actorId, workspaceId) === null) return pgError(403, "42501", "Sin permiso para categorizar");
  if (doc.status !== "revision" && doc.status !== "aprobado") return { status: 200, body: "conflict" };

  doc.category = category;
  doc.updated_at = now();
  audit(actorId, workspaceId, "document.categorized", "document", documentId, { category });
  return { status: 200, body: "saved" };
}

/**
 * `suggest_category` de la 0011: **propone**, no escribe. El doble devuelve lo que diga
 * `CATEGORY_PROPOSALS` para que el E2E pueda probar las dos caras (con y sin propuestas).
 */
function suggestCategory(args: Row, actor: Actor): Reply {
  if (actor.kind !== "service") return pgError(404, "PGRST202", "suggest_category solo para service_role");
  const documentId = asString(args.p_document);
  const propuestas = documentId === null ? undefined : CATEGORY_PROPOSALS[documentId];
  return { status: 200, body: propuestas === undefined ? [] : propuestas.map((p) => ({ ...p })) };
}

function hasRole(args: Row, actor: Actor): Reply {
  const workspaceId = asString(args.ws);
  const roles = asStringArray(args.roles);
  if (actor.kind === "service") return { status: 200, body: true };
  if (actor.kind !== "user" || workspaceId === null) return { status: 200, body: false };
  const role = roleOf(actor.id, workspaceId);
  return { status: 200, body: role !== null && roles.includes(role) };
}

function validationContext(args: Row, actor: Actor): Reply {
  if (actor.kind !== "service") return pgError(404, "PGRST202", "validation_context solo para service_role");
  const executionId = asString(args.p_execution);
  const execution = db.executions.find((row) => row.id === executionId);
  const documentId = execution === undefined ? null : String(execution.document_id);
  const context = documentId === null ? undefined : VALIDATION_CONTEXT[documentId];
  if (context === undefined) return { status: 200, body: [] };
  return { status: 200, body: [{ duplicate: context.duplicate, iban_changed: context.iban_changed }] };
}

/** `ingest_document`: documento y ejecución en cola. El avance lo marca el test (spec 009). */
function ingestDocument(args: Row, actor: Actor): Reply {
  if (actor.kind !== "service") return pgError(404, "PGRST202", "ingest_document solo para service_role");
  const documentId = asString(args.p_document);
  const workspaceId = asString(args.p_workspace);
  if (documentId === null || workspaceId === null) return pgError(400, "22023", "Parámetros no válidos");
  const executionId = `a6666666-6666-4666-8666-${String(db.executions.length).padStart(12, "0")}`;
  db.executions.push({
    id: executionId,
    workspace_id: workspaceId,
    document_id: documentId,
    status: "en_cola",
    attempt: 0,
    last_error: null,
    started_at: null,
    finished_at: null,
    created_at: now(),
    updated_at: now(),
  });
  return { status: 200, body: executionId };
}

function rpc(name: string, args: Row, actor: Actor): Reply {
  switch (name) {
    case "ingest_document":
      return ingestDocument(args, actor);
    case "has_role":
      return hasRole(args, actor);
    case "validation_context":
      return validationContext(args, actor);
    case "review_document":
      return reviewDocument(args, actor);
    case "reject_document":
      return rejectDocument(args, actor);
    case "retry_execution":
      return retryExecution(args, actor);
    case "mark_exported":
      return markExported(args, actor);
    case "set_category":
      return setCategory(args, actor);
    case "suggest_category":
      return suggestCategory(args, actor);
    case "my_pending_invitations":
      return { status: 200, body: [] };
    default:
      return pgError(404, "PGRST202", `Función no implementada en el doble: ${name}`);
  }
}

// ---------------------------------------------------------------- Storage

let pdfBytes: Buffer | null = null;

async function pdf(): Promise<Buffer> {
  pdfBytes ??= await readFile(fileURLToPath(new URL(PDF_FIXTURE, import.meta.url)));
  return pdfBytes;
}

// ---------------------------------------------------------------- HTTP

async function readBody(request: IncomingMessage): Promise<Json> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") return {};
  try {
    const parsed: Json = JSON.parse(text);
    return parsed;
  } catch {
    return {};
  }
}

async function handle(request: IncomingMessage, url: URL): Promise<Reply> {
  const path = url.pathname;
  const method = request.method ?? "GET";
  const actor = actorFrom(request);
  calls.push(`${method} ${path}`);

  // --- utilidades del propio doble
  if (path === "/__stub/health") return { status: 200, body: { status: "ok" } };
  if (path === "/__stub/reset" && method === "POST") {
    db = seed();
    calls = [];
    return { status: 200, body: { status: "reset" } };
  }
  if (path === "/__stub/calls") return { status: 200, body: calls };
  if (path === "/__stub/db" && method === "GET") {
    const table = url.searchParams.get("table") ?? "";
    return isTable(table) ? { status: 200, body: db[table] } : pgError(404, "PGRST205", "Tabla desconocida");
  }

  if (path === "/__stub/execution" && method === "POST") {
    const status = url.searchParams.get("status");
    const execution = db.executions.at(-1);
    if (execution === undefined || status === null) return pgError(400, "22023", "Sin ejecución o sin estado");
    execution.status = status;
    execution.attempt = Number(url.searchParams.get("attempt") ?? "1");
    return { status: 200, body: { id: execution.id ?? null } };
  }

  // --- GoTrue
  if (path === "/auth/v1/token" && method === "POST") {
    const grant = url.searchParams.get("grant_type");
    const body = asObject(await readBody(request)) ?? {};
    if (grant === "refresh_token") return { status: 200, body: session() };
    const email = asString(body.email);
    const password = asString(body.password);
    if (email !== STUB_USER.email || password !== STUB_USER.password) {
      return { status: 400, body: { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" } };
    }
    return { status: 200, body: session() };
  }
  if (path === "/auth/v1/user") {
    if (actor.kind !== "user") {
      return { status: 401, body: { code: 401, error_code: "bad_jwt", msg: "invalid claim: missing sub claim" } };
    }
    return { status: 200, body: userObject() };
  }
  if (path === "/auth/v1/logout" && method === "POST") return { status: 204, body: null };
  if (path === "/auth/v1/signup" && method === "POST") return { status: 200, body: session() };

  // --- Edge Functions: el E2E nunca debe llamar a `flowpilot-embed` de verdad (nDSG y coste).
  // Se responde 503 a propósito: el embedding es opcional y `embedDocument` lo da por fallido.
  if (path.startsWith("/functions/v1/")) {
    return { status: 503, body: { error: "edge_functions_desactivadas_en_e2e" } };
  }

  // --- Storage
  if (path.startsWith(`/storage/v1/object/sign/${BUCKET}/`) && method === "POST") {
    const objectPath = path.slice(`/storage/v1/object/sign/${BUCKET}/`.length);
    return { status: 200, body: { signedURL: `/object/sign/${BUCKET}/${objectPath}?token=doble-e2e` } };
  }
  if (path.startsWith(`/storage/v1/object/${BUCKET}/`) && method === "POST") {
    await readBody(request);
    return { status: 200, body: { Key: path.slice("/storage/v1/object/".length), Id: "doble-e2e" } };
  }
  if (path.startsWith(`/storage/v1/object/`) && method === "GET") {
    return {
      status: 200,
      body: await pdf(),
      headers: { "content-type": "application/pdf", "cache-control": "no-store" },
    };
  }

  // --- PostgREST
  if (path.startsWith("/rest/v1/rpc/")) {
    const name = path.slice("/rest/v1/rpc/".length);
    const args = asObject(await readBody(request)) ?? {};
    return rpc(name, args, actor);
  }
  if (path.startsWith("/rest/v1/")) {
    const table = path.slice("/rest/v1/".length);
    if (!isTable(table)) return pgError(404, "PGRST205", `Tabla no implementada en el doble: ${table}`);
    if (method === "GET" || method === "HEAD") return select(table, url.searchParams, actor);
    return pgError(405, "PGRST105", `El doble no acepta ${method} sobre ${table}`);
  }

  return pgError(404, "PGRST000", `Ruta no implementada en el doble: ${method} ${path}`);
}

export function startStub(port: number): Promise<Server> {
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    handle(request, url)
      .then((reply) => {
        if (Buffer.isBuffer(reply.body)) {
          response.writeHead(reply.status, reply.headers ?? {});
          response.end(reply.body);
          return;
        }
        const payload = reply.body === null ? "" : JSON.stringify(reply.body);
        response.writeHead(reply.status, {
          "content-type": "application/json; charset=utf-8",
          "content-range": `0-${Math.max(0, (Array.isArray(reply.body) ? reply.body.length : 1) - 1)}/*`,
          ...reply.headers,
        });
        response.end(payload);
      })
      .catch((error: unknown) => {
        response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ code: "stub_error", message: String(error) }));
      });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

/** Ids a mano para los mensajes de arranque: deja claro contra qué datos corre el E2E. */
export const SUMMARY = {
  workspace: STUB_WORKSPACE.id,
  user: STUB_USER.email,
  documents: Object.values(DOC).length,
} as const;
