// © 2026 VIDAL ECOSYSTEM
// Migración 0010: revisión humana, rechazo, reintento y exportación (spec 005, ADR-0011).
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000f1";
const EDITOR = "00000000-0000-4000-8000-0000000000f2";
const REVIEWER = "00000000-0000-4000-8000-0000000000f3";
const OTHER = "00000000-0000-4000-8000-0000000000f4";
const WS = "90000000-0000-4000-8000-000000000001";
const WS2 = "90000000-0000-4000-8000-000000000002";
const DENIED = "42501";
const INVALID = "22023";

const db = new Client({ connectionString: testDatabaseUrl() });

const draft = {
  supplier_name: { value: "Muster Elektro AG", confidence: 0.95 },
  invoice_number: { value: "R-1", confidence: 0.95 },
  total_amount: { value: 1081, confidence: 0.95 },
  iban: { value: "CH9300762011623852957", confidence: 0.95 },
};
const validation = (fails: string[] = []) => ({
  schema_version: 1,
  auto_approvable: fails.length === 0,
  rules: fails.map((code) => ({ code, status: "fail", field: null })),
});

async function server<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("set role service_role");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.query("reset role");
  }
}
const one = async (sql: string, params: unknown[]) => (await server<{ r: unknown }>(sql, params))[0]?.r;

/** Documento en revisión con borrador. Devuelve ids. */
async function inReview(ws = WS): Promise<{ doc: string; execution: string }> {
  const doc = randomUUID();
  const { rows } = await db.query<{ id: string }>(
    "select flowpilot.ingest_document($1, $2, null, $3, 'f.pdf', 100, $4) as id",
    [doc, ws, ws === WS ? OWNER : OTHER, createHash("sha256").update(randomUUID()).digest("hex")],
  );
  const execution = rows[0]?.id ?? "";
  await db.query("update flowpilot.documents set status = 'revision', extracted = $2::jsonb, validation = $3::jsonb where id = $1", [
    doc,
    JSON.stringify(draft),
    JSON.stringify(validation()),
  ]);
  return { doc, execution };
}

const review = (actor: string, doc: string, opts: { version?: number; reviewed?: unknown; fails?: string[]; confirmed?: string[]; reason?: string | null; approve?: boolean } = {}) =>
  one("select flowpilot.review_document($1, $2, $3, $4::jsonb, $5::jsonb, $6::text[], $7, $8) as r", [
    actor,
    doc,
    opts.version ?? 0,
    opts.reviewed === undefined ? null : JSON.stringify(opts.reviewed),
    JSON.stringify(validation(opts.fails)),
    opts.confirmed ?? [],
    opts.reason ?? null,
    opts.approve ?? false,
  ]);

async function documentRow(doc: string) {
  const { rows } = await db.query<{ status: string; reviewed: unknown; review_version: number; reviewed_by: string | null; exported_at: string | null }>(
    "select status, reviewed, review_version, reviewed_by, exported_at from flowpilot.documents where id = $1",
    [doc],
  );
  return rows[0];
}
const lastAudit = async (action: string) =>
  (await db.query<{ actor_id: string; details: Record<string, unknown> }>("select actor_id, details from flowpilot.audit_log where action = $1 order by id desc limit 1", [action])).rows[0];

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'o@t.l'),($2,'e@t.l'),($3,'r@t.l'),($4,'x@t.l')", [OWNER, EDITOR, REVIEWER, OTHER]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1,'Muster AG',$2),($3,'Otra GmbH',$4)", [WS, OWNER, WS2, OTHER]);
  await db.query(
    "insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($1,$3,'editor'),($1,$4,'reviewer'),($5,$6,'owner')",
    [WS, OWNER, EDITOR, REVIEWER, WS2, OTHER],
  );
});

beforeEach(async () => {
  await db.query("delete from flowpilot.documents");
  await db.query("delete from flowpilot.supplier_last_iban"); // M-2: sobrevive a `documents`, aislar tests
});

afterAll(async () => {
  await db.end();
});

describe("review_document: corregir", () => {
  it("el revisor guarda correcciones sin tocar el borrador y sube la versión", async () => {
    const { doc } = await inReview();
    const reviewed = { ...draft, invoice_number: { value: "R-2", confidence: 1 } };
    expect(await review(REVIEWER, doc, { reviewed })).toBe("saved");
    const row = await documentRow(doc);
    expect(row).toMatchObject({ status: "revision", reviewed, review_version: 1, reviewed_by: REVIEWER });
    const { rows } = await db.query("select extracted from flowpilot.documents where id = $1", [doc]);
    expect(rows[0]?.extracted).toEqual(draft);
  });

  it("audita los campos cambiados, nunca los valores", async () => {
    const { doc } = await inReview();
    await review(EDITOR, doc, { reviewed: { ...draft, invoice_number: { value: "SECRETO-99", confidence: 1 } } });
    const audit = await lastAudit("document.corrected");
    expect(audit).toMatchObject({ actor_id: EDITOR, details: { fields: ["invoice_number"] } });
    expect(JSON.stringify(audit)).not.toContain("SECRETO-99");
  });

  it("confirmar un campo sin cambiar su valor (solo sube la confianza) no lo cuenta como corrección", async () => {
    const { doc } = await inReview();
    await review(EDITOR, doc, {
      reviewed: {
        supplier_name: { value: "Muster Elektro AG", confidence: 1 },
        invoice_number: { value: "R-7", confidence: 1 },
        total_amount: { value: 1081, confidence: 1 },
      },
    });
    const audit = await lastAudit("document.corrected");
    expect(audit).toMatchObject({ details: { fields: ["invoice_number"] } });
  });

  it("versión antigua: conflicto sin cambios", async () => {
    const { doc } = await inReview();
    await review(REVIEWER, doc, { reviewed: draft });
    expect(await review(EDITOR, doc, { version: 0, approve: true })).toBe("conflict");
    expect((await documentRow(doc))?.status).toBe("revision");
  });

  it("un miembro de otro espacio o alguien sin espacio no puede", async () => {
    const { doc } = await inReview();
    expect(await sqlState(() => review(OTHER, doc))).toBe(DENIED);
    expect(await sqlState(() => review(randomUUID(), doc))).toBe(DENIED);
  });

  it("documento inexistente: not_found", async () => {
    expect(await review(OWNER, randomUUID())).toBe("not_found");
  });
});

describe("review_document: aprobar", () => {
  it("sin errores aprueba y audita", async () => {
    const { doc } = await inReview();
    expect(await review(REVIEWER, doc, { approve: true })).toBe("approved");
    expect((await documentRow(doc))?.status).toBe("aprobado");
    expect(await lastAudit("document.approved")).toMatchObject({ actor_id: REVIEWER, details: { confirmed: [] } });
  });

  it("con un error sin confirmar no aprueba", async () => {
    const { doc } = await inReview();
    expect(await review(OWNER, doc, { approve: true, fails: ["duplicate"] })).toBe("unconfirmed_errors");
    expect((await documentRow(doc))?.status).toBe("revision");
  });

  it("confirmando cada error con motivo aprueba y audita los códigos", async () => {
    const { doc } = await inReview();
    expect(await review(OWNER, doc, { approve: true, fails: ["iban_changed"], confirmed: ["iban_changed"], reason: "cambio_cuenta_confirmado" })).toBe("approved");
    expect(await lastAudit("document.approved")).toMatchObject({
      actor_id: OWNER,
      details: { confirmed: ["iban_changed"], reason: "cambio_cuenta_confirmado" },
    });
  });

  it("un motivo fuera de la lista no aprueba: el registro no guarda texto libre (ADR-0013)", async () => {
    const { doc } = await inReview();
    const opts = { approve: true, fails: ["iban_changed"], confirmed: ["iban_changed"], reason: "El proveedor cambió de banco" };
    expect(await sqlState(() => review(OWNER, doc, opts))).toBe(INVALID);
    expect((await documentRow(doc))?.status).toBe("revision");
  });

  it("sin errores confirmados no se anota ningún motivo", async () => {
    const { doc } = await inReview();
    await review(OWNER, doc, { approve: true, reason: "otro" });
    expect((await lastAudit("document.approved"))?.details).toEqual({ confirmed: [] });
  });

  it("confirmar sin motivo es inválido", async () => {
    const { doc } = await inReview();
    expect(await sqlState(() => review(OWNER, doc, { approve: true, fails: ["iban_changed"], confirmed: ["iban_changed"] }))).toBe(INVALID);
  });

  it("un documento ya aprobado no se vuelve a decidir", async () => {
    const { doc } = await inReview();
    await review(OWNER, doc, { approve: true });
    expect(await review(OWNER, doc, { version: 1, approve: true })).toBe("conflict");
  });
});

describe("review_document: recuerda el último IBAN (M-2)", () => {
  const lastIban = async (ws: string, key: string) =>
    (await server<{ iban: string }>("select iban from flowpilot.supplier_last_iban where workspace_id = $1 and supplier_key = $2", [ws, key]))[0]?.iban;
  const supplierKey = "name:muster elektro ag";

  it("al aprobar guarda el IBAN del proveedor", async () => {
    const { doc } = await inReview();
    expect(await review(REVIEWER, doc, { approve: true })).toBe("approved");
    expect(await lastIban(WS, supplierKey)).toBe("CH9300762011623852957");
  });

  it("guardar correcciones sin aprobar no toca la tabla (M-2: solo al aprobar)", async () => {
    const { doc } = await inReview();
    await review(EDITOR, doc, { reviewed: { ...draft, iban: { value: "CH4431999123000889012", confidence: 1 } } });
    expect(await lastIban(WS, supplierKey)).toBeUndefined();
  });

  it("al aprobar, usa el IBAN corregido por la persona, no el borrador", async () => {
    const { doc } = await inReview();
    await review(EDITOR, doc, { reviewed: { ...draft, iban: { value: "CH4431999123000889012", confidence: 1 } } });
    await review(REVIEWER, doc, { version: 1, approve: true });
    expect(await lastIban(WS, supplierKey)).toBe("CH4431999123000889012");
  });

  it("un rechazo no guarda el IBAN", async () => {
    const { doc } = await inReview();
    await db.query("select flowpilot.reject_document($1, $2, $3, $4)", [REVIEWER, doc, 0, "duplicado"]);
    expect(await lastIban(WS, supplierKey)).toBeUndefined();
  });

  it("sin IBAN en los datos aprobados no escribe nada", async () => {
    const sinIban = { ...draft, iban: { value: null, confidence: 0 } };
    const doc = randomUUID();
    await db.query("select flowpilot.ingest_document($1, $2, null, $3, 'f.pdf', 100, $4)", [doc, WS, OWNER, createHash("sha256").update(randomUUID()).digest("hex")]);
    await db.query("update flowpilot.documents set status = 'revision', extracted = $2::jsonb, validation = $3::jsonb where id = $1", [doc, JSON.stringify(sinIban), JSON.stringify(validation())]);
    expect(await review(REVIEWER, doc, { approve: true })).toBe("approved");
    expect(await lastIban(WS, supplierKey)).toBeUndefined();
  });

  it("una aprobación posterior más antigua no retrocede el IBAN guardado", async () => {
    await server("select flowpilot.remember_supplier_iban($1, $2, $3, now())", [WS, supplierKey, "CH9300762011623852957"]);
    await server("select flowpilot.remember_supplier_iban($1, $2, $3, now() - interval '1 day')", [WS, supplierKey, "CH4431999123000889012"]);
    expect(await lastIban(WS, supplierKey)).toBe("CH9300762011623852957");
  });

  it("nadie autenticado puede leer la tabla directamente", async () => {
    await as(db, { role: "authenticated", userId: OWNER }, async () => {
      expect(await sqlState(() => db.query("select * from flowpilot.supplier_last_iban"))).toBe(DENIED);
    });
  });

  it("nadie autenticado puede escribir la tabla directamente", async () => {
    await as(db, { role: "authenticated", userId: OWNER }, async () => {
      expect(await sqlState(() => db.query("select flowpilot.remember_supplier_iban($1, 'x', 'CH00', now())", [WS]))).toBe(DENIED);
    });
  });
});

describe("reject_document", () => {
  const reject = (actor: string, doc: string, reason: string, version = 0) =>
    one("select flowpilot.reject_document($1, $2, $3, $4) as r", [actor, doc, version, reason]);

  it("rechaza con un motivo de la lista y lo audita", async () => {
    const { doc } = await inReview();
    expect(await reject(REVIEWER, doc, "duplicado")).toBe("rejected");
    expect((await documentRow(doc))?.status).toBe("rechazado");
    expect(await lastAudit("document.rejected")).toMatchObject({ actor_id: REVIEWER, details: { reason: "duplicado" } });
  });

  it("un motivo fuera de la lista es inválido", async () => {
    const { doc } = await inReview();
    expect(await sqlState(() => reject(OWNER, doc, "porque sí"))).toBe(INVALID);
  });

  it("otro espacio no puede rechazar", async () => {
    const { doc } = await inReview();
    expect(await sqlState(() => reject(OTHER, doc, "otro"))).toBe(DENIED);
  });
});

describe("retry_execution", () => {
  const retry = (actor: string, execution: string) => one("select flowpilot.retry_execution($1, $2) as r", [actor, execution]);

  async function failed(): Promise<{ doc: string; execution: string }> {
    const ids = await inReview();
    await db.query("update flowpilot.executions set status = 'fallido' where id = $1", [ids.execution]);
    await db.query("update flowpilot.jobs set status = 'failed', attempts = 4 where execution_id = $1", [ids.execution]);
    await db.query("update flowpilot.documents set status = 'fallido' where id = $1", [ids.doc]);
    return ids;
  }

  it("el propietario crea una ejecución nueva en cola y conserva la fallida", async () => {
    const { doc, execution } = await failed();
    const fresh = await retry(OWNER, execution);
    expect(typeof fresh).toBe("string");
    expect(fresh).not.toBe(execution);
    const { rows } = await db.query(
      "select e.status, j.status as job, j.attempts from flowpilot.executions e join flowpilot.jobs j on j.execution_id = e.id where e.id = $1",
      [fresh],
    );
    expect(rows[0]).toEqual({ status: "en_cola", job: "pending", attempts: 0 });
    expect((await documentRow(doc))?.status).toBe("recibido");
    const old = await db.query("select status from flowpilot.executions where id = $1", [execution]);
    expect(old.rows[0]?.status).toBe("fallido");
    expect(await lastAudit("execution.retried")).toMatchObject({ actor_id: OWNER });
  });

  it("el editor no puede reintentar", async () => {
    const { execution } = await failed();
    expect(await sqlState(() => retry(EDITOR, execution))).toBe(DENIED);
  });

  it("solo desde fallido", async () => {
    const { execution } = await inReview();
    expect(await retry(OWNER, execution)).toBe("conflict");
  });
});

describe("mark_exported", () => {
  const mark = (actor: string, docs: string[], ws = WS) => one("select flowpilot.mark_exported($1, $2, $3::uuid[]) as r", [actor, ws, docs]);

  it("el editor marca solo los aprobados no exportados y lo audita", async () => {
    const approved = await inReview();
    const pending = await inReview();
    await review(OWNER, approved.doc, { approve: true });
    expect(await mark(EDITOR, [approved.doc, pending.doc])).toBe(1);
    expect((await documentRow(approved.doc))?.exported_at).not.toBeNull();
    expect((await documentRow(pending.doc))?.exported_at).toBeNull();
    expect(await lastAudit("export.created")).toMatchObject({ actor_id: EDITOR, details: { count: 1 } });
    expect(await mark(EDITOR, [approved.doc])).toBe(0);
  });

  it("el revisor no puede exportar", async () => {
    expect(await sqlState(() => mark(REVIEWER, []))).toBe(DENIED);
  });

  it("no marca documentos de otro espacio", async () => {
    const foreign = await inReview(WS2);
    await db.query("update flowpilot.documents set status = 'aprobado' where id = $1", [foreign.doc]);
    expect(await mark(OWNER, [foreign.doc])).toBe(0);
  });
});

describe("privilegios", () => {
  it.each([
    `select flowpilot.review_document('${OWNER}', '${WS}', 0, null, '{}'::jsonb, '{}', null, false)`,
    `select flowpilot.reject_document('${OWNER}', '${WS}', 0, 'otro')`,
    `select flowpilot.retry_execution('${OWNER}', '${WS}')`,
    `select flowpilot.mark_exported('${OWNER}', '${WS}', '{}')`,
  ])("un usuario autenticado no puede llamar directamente: %s", async (sql) => {
    await as(db, { role: "authenticated", userId: OWNER }, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });

  it("los miembros leen el estado de revisión de sus documentos; otro espacio no", async () => {
    const { doc } = await inReview();
    await as(db, { role: "authenticated", userId: REVIEWER }, async () => {
      expect((await db.query("select review_version from flowpilot.documents where id = $1", [doc])).rows).toHaveLength(1);
    });
    await as(db, { role: "authenticated", userId: OTHER }, async () => {
      expect((await db.query("select 1 from flowpilot.documents where id = $1", [doc])).rows).toHaveLength(0);
    });
  });
});
