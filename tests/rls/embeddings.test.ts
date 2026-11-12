// © 2026 VIDAL ECOSYSTEM
// Migración 0011: embeddings y sugerencia de categoría contable (ADR-0012, decisión 4).
// Criterio: los vectores no cruzan espacios y la sugerencia nunca escribe el dato final.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000e1";
const REVIEWER = "00000000-0000-4000-8000-0000000000e2";
const OTHER = "00000000-0000-4000-8000-0000000000e3";
const WS = "b0000000-0000-4000-8000-000000000001";
const WS2 = "b0000000-0000-4000-8000-000000000002";
const DENIED = "42501";
const INVALID = "22023";

const db = new Client({ connectionString: testDatabaseUrl() });

/** 384 números deterministas: eje dominante + una pizca en el siguiente. Nunca llama a la Edge Function. */
function vector(axis: number, tilt = 0): string {
  const values = Array.from({ length: 384 }, (_, i) => (i === axis % 384 ? 1 : i === (axis + 1) % 384 ? tilt : 0));
  return `[${values.join(",")}]`;
}
const SHORT = `[${Array.from({ length: 10 }, () => 0.1).join(",")}]`;

const extracted = (vat: string | null) => ({
  supplier_name: { value: "Muster Elektro AG", confidence: 0.95 },
  supplier_vat_id: { value: vat, confidence: 0.95 },
  invoice_number: { value: `R-${randomUUID().slice(0, 8)}`, confidence: 0.95 },
  total_amount: { value: 1081, confidence: 0.95 },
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

type DocOpts = { ws?: string; status?: string; vat?: string | null; category?: string | null; embedding?: string | null };

/** Documento listo para probar: estado, proveedor, categoría y embedding a voluntad. */
async function makeDocument(opts: DocOpts = {}): Promise<string> {
  const ws = opts.ws ?? WS;
  const doc = randomUUID();
  await db.query("select flowpilot.ingest_document($1, $2, null, $3, 'f.pdf', 100, $4)", [
    doc,
    ws,
    ws === WS ? OWNER : OTHER,
    createHash("sha256").update(randomUUID()).digest("hex"),
  ]);
  await db.query("update flowpilot.documents set status = $2::flowpilot.document_status, extracted = $3::jsonb, category = $4 where id = $1", [
    doc,
    opts.status ?? "revision",
    JSON.stringify(extracted(opts.vat === undefined ? "CHE-123.456.788 MWST" : opts.vat)),
    opts.category ?? null,
  ]);
  if (opts.embedding) await save(doc, opts.embedding);
  return doc;
}

const save = (doc: string, embedding: string, model = "gte-small", content = "Muster Elektro AG · CHE-123.456.788 · CHF") =>
  one("select flowpilot.save_embedding($1, $2, $3::extensions.vector, $4) as r", [doc, content, embedding, model]);

const setCategory = (actor: string, doc: string, category: string | null) =>
  one("select flowpilot.set_category($1, $2, $3) as r", [actor, doc, category]);

const suggest = (actor: string, doc: string, limit = 3) =>
  server<{ category: string; score: string; source: string }>("select * from flowpilot.suggest_category($1, $2, $3)", [actor, doc, limit]);

const categoryOf = async (doc: string) =>
  (await db.query<{ category: string | null }>("select category from flowpilot.documents where id = $1", [doc])).rows[0]?.category ?? null;
const lastAudit = async (action: string) =>
  (await db.query<{ actor_id: string; details: Record<string, unknown> }>(
    "select actor_id, details from flowpilot.audit_log where action = $1 order by id desc limit 1",
    [action],
  )).rows[0];

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'o@t.l'),($2,'r@t.l'),($3,'x@t.l')", [OWNER, REVIEWER, OTHER]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1,'Muster AG',$2),($3,'Otra GmbH',$4)", [WS, OWNER, WS2, OTHER]);
  await db.query(
    "insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($1,$3,'reviewer'),($4,$5,'owner')",
    [WS, OWNER, REVIEWER, WS2, OTHER],
  );
});

beforeEach(async () => {
  await db.query("delete from flowpilot.documents");
});

afterAll(async () => {
  await db.end();
});

describe("RLS de document_embeddings", () => {
  it("activada y forzada, y solo con política de lectura (nadie escribe desde el cliente)", async () => {
    const { rows } = await db.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'flowpilot' and c.relname = 'document_embeddings'`,
    );
    expect(rows[0]).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true });
    const policies = await db.query<{ cmd: string }>("select cmd from pg_policies where schemaname = 'flowpilot' and tablename = 'document_embeddings'");
    expect(policies.rows.map((p) => p.cmd)).toEqual(["SELECT"]);
  });

  // Prueba de control: si la política de lectura deja de filtrar por espacio, este test falla.
  it("un miembro lee los embeddings de su espacio y nadie los de otro", async () => {
    const mine = await makeDocument({ embedding: vector(3) });
    const foreign = await makeDocument({ ws: WS2, embedding: vector(3) });
    await as(db, { role: "authenticated", userId: REVIEWER }, async () => {
      expect((await db.query("select document_id from flowpilot.document_embeddings where document_id = $1", [mine])).rows).toHaveLength(1);
      expect((await db.query("select document_id from flowpilot.document_embeddings where document_id = $1", [foreign])).rows).toHaveLength(0);
    });
    await as(db, { role: "authenticated", userId: OTHER }, async () => {
      expect((await db.query("select document_id from flowpilot.document_embeddings where document_id = $1", [mine])).rows).toHaveLength(0);
    });
  });

  it("anon no lee nada", async () => {
    await makeDocument({ embedding: vector(1) });
    await as(db, { role: "anon" }, async () => {
      expect(await sqlState(() => db.query("select * from flowpilot.document_embeddings"))).toBe(DENIED);
    });
  });

  it.each([
    `insert into flowpilot.document_embeddings (document_id, workspace_id, content, embedding, model)
       values (gen_random_uuid(), gen_random_uuid(), 'x', '${vector(1)}'::extensions.vector, 'm')`,
    "update flowpilot.document_embeddings set content = 'x'",
    "delete from flowpilot.document_embeddings",
  ])(
    "un usuario autenticado no puede escribir: %s",
    async (sql) => {
      await makeDocument({ embedding: vector(1) });
      await as(db, { role: "authenticated", userId: OWNER }, async () => {
        expect(await sqlState(() => db.query(sql))).toBe(DENIED);
      });
    },
  );
});

describe("privilegios de las funciones", () => {
  const calls = [
    `select flowpilot.save_embedding('${WS}', 'x', '[1]'::extensions.vector, 'gte-small')`,
    `select flowpilot.set_category('${OWNER}', '${WS}', 'Material')`,
    `select * from flowpilot.suggest_category('${OWNER}', '${WS}', 3)`,
  ];

  it.each(calls)("anon no puede llamar: %s", async (sql) => {
    await as(db, { role: "anon" }, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });

  it.each(calls)("un usuario autenticado no puede llamar: %s", async (sql) => {
    await as(db, { role: "authenticated", userId: OWNER }, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });
});

describe("save_embedding", () => {
  it("guarda y toma el espacio del documento, nunca de un parámetro", async () => {
    const doc = await makeDocument();
    expect(await save(doc, vector(5))).toBe("saved");
    const { rows } = await db.query<{ workspace_id: string; model: string }>(
      "select workspace_id, model from flowpilot.document_embeddings where document_id = $1",
      [doc],
    );
    expect(rows[0]).toMatchObject({ workspace_id: WS, model: "gte-small" });
  });

  it("vuelve a guardar sobre el mismo documento sin duplicar filas", async () => {
    const doc = await makeDocument();
    await save(doc, vector(5), "gte-small", "primera");
    expect(await save(doc, vector(6), "gte-small", "segunda")).toBe("saved");
    const { rows } = await db.query<{ content: string }>("select content from flowpilot.document_embeddings where document_id = $1", [doc]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.content).toBe("segunda");
  });

  it("documento inexistente: not_found, sin fila", async () => {
    expect(await save(randomUUID(), vector(1))).toBe("not_found");
    expect((await db.query("select 1 from flowpilot.document_embeddings")).rows).toHaveLength(0);
  });

  it("un vector que no tiene 384 dimensiones es inválido", async () => {
    const doc = await makeDocument();
    expect(await sqlState(() => save(doc, SHORT))).toBe(INVALID);
  });

  it("se borra con su documento (retención de ADR-0005)", async () => {
    const doc = await makeDocument({ embedding: vector(2) });
    await db.query("delete from flowpilot.documents where id = $1", [doc]);
    expect((await db.query("select 1 from flowpilot.document_embeddings where document_id = $1", [doc])).rows).toHaveLength(0);
  });
});

describe("set_category", () => {
  it("un miembro guarda la categoría y queda auditada", async () => {
    const doc = await makeDocument();
    expect(await setCategory(REVIEWER, doc, "  Material  ")).toBe("saved");
    expect(await categoryOf(doc)).toBe("Material");
    expect(await lastAudit("document.categorized")).toMatchObject({ actor_id: REVIEWER, details: { category: "Material" } });
  });

  it("también sobre un documento ya aprobado", async () => {
    const doc = await makeDocument({ status: "aprobado" });
    expect(await setCategory(OWNER, doc, "Fahrzeugkosten")).toBe("saved");
  });

  it("quien no es miembro del espacio no puede", async () => {
    const doc = await makeDocument();
    expect(await sqlState(() => setCategory(OTHER, doc, "Material"))).toBe(DENIED);
    expect(await sqlState(() => setCategory(randomUUID(), doc, "Material"))).toBe(DENIED);
    expect(await categoryOf(doc)).toBeNull();
  });

  it("fuera de revisión o aprobado: conflicto sin cambios", async () => {
    const doc = await makeDocument({ status: "recibido" });
    expect(await setCategory(OWNER, doc, "Material")).toBe("conflict");
    expect(await categoryOf(doc)).toBeNull();
  });

  it("documento inexistente: not_found", async () => {
    expect(await setCategory(OWNER, randomUUID(), "Material")).toBe("not_found");
  });

  it("vacío borra la categoría; más de 60 caracteres es inválido", async () => {
    const doc = await makeDocument({ category: "Material" });
    expect(await setCategory(OWNER, doc, "   ")).toBe("saved");
    expect(await categoryOf(doc)).toBeNull();
    expect(await sqlState(() => setCategory(OWNER, doc, "x".repeat(61)))).toBe(INVALID);
  });
});

describe("suggest_category", () => {
  it("prefiere la fuente 'proveedor' cuando hay histórico del mismo CHE", async () => {
    await makeDocument({ status: "aprobado", category: "Material", embedding: vector(9) });
    await makeDocument({ status: "aprobado", category: "Material", embedding: vector(9) });
    await makeDocument({ status: "aprobado", category: "Werkzeug", embedding: vector(0) });
    const doc = await makeDocument({ embedding: vector(0) });

    const rows = await suggest(OWNER, doc);
    expect(rows[0]).toMatchObject({ category: "Material", source: "proveedor" });
    expect(Number(rows[0]?.score)).toBe(1);
    // La similitud completa, sin repetir la categoría ya propuesta.
    expect(rows.slice(1).map((r) => r.source)).not.toContain("proveedor");
    expect(rows.map((r) => r.category)).toEqual([...new Set(rows.map((r) => r.category))]);
  });

  it("sin histórico del proveedor propone por similitud, con score = 1 - distancia", async () => {
    await makeDocument({ status: "aprobado", category: "Strom", vat: "CHE-109.322.551 MWST", embedding: vector(4) });
    await makeDocument({ status: "aprobado", category: "Lejos", vat: "CHE-109.322.551 MWST", embedding: vector(40) });
    const doc = await makeDocument({ vat: "CHE-111.111.111 MWST", embedding: vector(4, 0.1) });

    const rows = await suggest(OWNER, doc);
    expect(rows[0]).toMatchObject({ category: "Strom", source: "similitud" });
    expect(Number(rows[0]?.score)).toBeGreaterThan(0.9);
    expect(Number(rows[0]?.score)).toBeLessThan(1);
    expect(rows.every((r) => r.source === "similitud")).toBe(true);
  });

  it("la similitud solo mira documentos aprobados y con categoría", async () => {
    await makeDocument({ status: "revision", category: "EnRevision", vat: "CHE-109.322.551 MWST", embedding: vector(7) });
    await makeDocument({ status: "rechazado", category: "Rechazado", vat: "CHE-109.322.551 MWST", embedding: vector(7) });
    await makeDocument({ status: "aprobado", category: null, vat: "CHE-109.322.551 MWST", embedding: vector(7) });
    await makeDocument({ status: "aprobado", category: "Valido", vat: "CHE-109.322.551 MWST", embedding: vector(20) });
    const doc = await makeDocument({ vat: "CHE-111.111.111 MWST", embedding: vector(7) });

    expect((await suggest(OWNER, doc)).map((r) => r.category)).toEqual(["Valido"]);
  });

  it("no se propone a sí mismo", async () => {
    const doc = await makeDocument({ status: "aprobado", category: "SoloYo", vat: "CHE-111.111.111 MWST", embedding: vector(11) });
    expect(await suggest(OWNER, doc)).toEqual([]);
  });

  it("nunca mezcla espacios: ni por proveedor ni por similitud", async () => {
    await makeDocument({ ws: WS2, status: "aprobado", category: "DeOtroEspacio", embedding: vector(12) });
    const doc = await makeDocument({ embedding: vector(12) });
    expect(await suggest(OWNER, doc)).toEqual([]);

    const foreign = await makeDocument({ ws: WS2, embedding: vector(12) });
    expect((await suggest(OTHER, foreign)).map((r) => r.category)).toEqual(["DeOtroEspacio"]);
  });

  it("sin embedding devuelve solo la fuente 'proveedor'", async () => {
    await makeDocument({ status: "aprobado", category: "Material", embedding: vector(13) });
    await makeDocument({ status: "aprobado", category: "Otra", vat: "CHE-109.322.551 MWST", embedding: vector(13) });
    const doc = await makeDocument();
    const rows = await suggest(OWNER, doc);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ category: "Material", source: "proveedor" });
  });

  it("quien no es miembro no recibe sugerencias", async () => {
    const doc = await makeDocument({ embedding: vector(14) });
    expect(await sqlState(() => suggest(OTHER, doc))).toBe(DENIED);
  });

  it("documento inexistente: sin filas", async () => {
    expect(await suggest(OWNER, randomUUID())).toEqual([]);
  });

  it("respeta el límite pedido", async () => {
    for (const category of ["A", "B", "C", "D"]) {
      await makeDocument({ status: "aprobado", category, vat: "CHE-109.322.551 MWST", embedding: vector(30 + category.charCodeAt(0)) });
    }
    const doc = await makeDocument({ vat: "CHE-111.111.111 MWST", embedding: vector(31) });
    expect(await suggest(OWNER, doc, 2)).toHaveLength(2);
  });

  it("no escribe nada: la categoría del documento sigue vacía", async () => {
    await makeDocument({ status: "aprobado", category: "Material", embedding: vector(15) });
    const doc = await makeDocument({ embedding: vector(15) });
    await suggest(OWNER, doc);
    expect(await categoryOf(doc)).toBeNull();
  });
});
