// © 2026 VIDAL ECOSYSTEM
// Migración 0009: resultado de validación, duplicados y cambio de IBAN (spec 004, ADR-0010).
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000e1";
const OTHER = "00000000-0000-4000-8000-0000000000e2";
const WS = "80000000-0000-4000-8000-000000000001";
const WS2 = "80000000-0000-4000-8000-000000000002";
const DENIED = "42501";

const db = new Client({ connectionString: testDatabaseUrl() });
const owner = { role: "authenticated", userId: OWNER } as const;

type Draft = { uid?: string | null; name?: string; number?: string | null; iban?: string | null };
const extracted = (d: Draft) => ({
  supplier_name: { value: d.name ?? "Muster Elektro AG", confidence: 0.95 },
  supplier_vat_id: { value: d.uid === undefined ? "CHE-109.322.551 MWST" : d.uid, confidence: 0.95 },
  invoice_number: { value: d.number === undefined ? "R-1" : d.number, confidence: 0.95 },
  iban: { value: d.iban === undefined ? "CH9300762011623852957" : d.iban, confidence: 0.95 },
});

async function server<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("set role service_role");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.query("reset role");
  }
}

/** Crea un documento con borrador en un espacio. Devuelve su ejecución. */
async function doc(ws: string, draft: Draft | null, opts: { sha?: string; status?: string; user?: string } = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "select flowpilot.ingest_document($1, $2, null, $3, 'f.pdf', 100, $4) as id",
    [randomUUID(), ws, opts.user ?? (ws === WS ? OWNER : OTHER), opts.sha ?? createHash("sha256").update(randomUUID()).digest("hex")],
  );
  const execution = rows[0]?.id;
  if (!execution) throw new Error("ingest sin id");
  await db.query(
    "update flowpilot.documents d set extracted = $2::jsonb, status = coalesce($3::flowpilot.document_status, d.status) from flowpilot.executions e where e.id = $1 and d.id = e.document_id",
    [execution, draft ? JSON.stringify(extracted(draft)) : null, opts.status ?? null],
  );
  return execution;
}

/** Aplica una corrección humana sobre el documento de esa ejecución (ADR-0011). */
async function corregir(execution: string, draft: Draft): Promise<void> {
  await db.query(
    "update flowpilot.documents d set reviewed = $2::jsonb from flowpilot.executions e where e.id = $1 and d.id = e.document_id",
    [execution, JSON.stringify(extracted(draft))],
  );
}

async function context(execution: string) {
  return (await server<{ duplicate: boolean; iban_changed: boolean }>("select * from flowpilot.validation_context($1)", [execution]))[0];
}

/** Deja la ejecución en curso con el paso extract registrado, como tras B3. */
async function readyToValidate(execution: string): Promise<void> {
  await server("select * from flowpilot.claim_jobs('w', 50, 900)");
  await server("select flowpilot.record_step($1, 1, 'extract', 'ok', 1, null)", [execution]);
}

const result = { schema_version: 1, auto_approvable: true, rules: [] };
const save = async (execution: string, attempt = 1, value: unknown = result) =>
  (await server<{ r: string }>("select flowpilot.save_validation($1, $2, $3::jsonb, 4) as r", [execution, attempt, JSON.stringify(value)]))[0]?.r;

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'o@t.l'),($2,'x@t.l')", [OWNER, OTHER]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1,'Muster AG',$2),($3,'Otra GmbH',$4)", [WS, OWNER, WS2, OTHER]);
  await db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($3,$4,'owner')", [WS, OWNER, WS2, OTHER]);
});

beforeEach(async () => {
  await db.query("delete from flowpilot.documents");
  await db.query("delete from flowpilot.supplier_last_iban"); // M-2: sobrevive a `documents`, aislar tests
});

afterAll(async () => {
  await db.end();
});

describe("duplicate_key", () => {
  const key = async (draft: Draft) => (await db.query<{ k: string | null }>("select flowpilot.duplicate_key($1::jsonb) as k", [JSON.stringify(extracted(draft))])).rows[0]?.k;

  it("usa los dígitos del número CHE y el número de factura sin espacios", async () => {
    expect(await key({ uid: "CHE-109.322.551 MWST", number: "r 1" })).toBe(await key({ uid: "CHE109322551", number: "R1" }));
  });

  it("sin CHE usa el nombre normalizado", async () => {
    expect(await key({ uid: null, name: " Muster  Elektro AG ", number: "R-1" })).toBe(await key({ uid: null, name: "muster elektro ag", number: "R-1" }));
  });

  it("sin número de factura no hay clave", async () => {
    expect(await key({ number: null })).toBeNull();
  });
});

describe("validation_context: duplicados", () => {
  it("misma clave en el mismo espacio", async () => {
    await doc(WS, {});
    expect((await context(await doc(WS, {})))?.duplicate).toBe(true);
  });

  it("mismo archivo aunque el borrador difiera", async () => {
    const sha = "a".repeat(64);
    await doc(WS, { number: "R-1" }, { sha });
    expect((await context(await doc(WS, { number: "R-2" }, { sha })))?.duplicate).toBe(true);
  });

  it("no se compara con otro espacio ni consigo mismo", async () => {
    await doc(WS2, {});
    expect((await context(await doc(WS, {})))?.duplicate).toBe(false);
  });

  it("la corrección humana manda: corregido el número, el reenvío es duplicado (A-1)", async () => {
    // Caso real del MVP: el extractor no lee bien el número y una persona lo corrige.
    const primero = await doc(WS, { number: "ESCANEO-ILEGIBLE" });
    await corregir(primero, { number: "F-002" });
    expect((await context(await doc(WS, { number: "F-002" })))?.duplicate).toBe(true);
  });

  it("corregir el número del documento nuevo también lo compara con el histórico", async () => {
    await doc(WS, { number: "F-003" });
    const segundo = await doc(WS, { number: "ILEGIBLE" });
    await corregir(segundo, { number: "F-003" });
    expect((await context(segundo))?.duplicate).toBe(true);
  });

  it("otro número de factura no es duplicado", async () => {
    await doc(WS, { number: "R-1" });
    expect((await context(await doc(WS, { number: "R-2" })))?.duplicate).toBe(false);
  });
});

describe("validation_context: cambio de IBAN", () => {
  it("un IBAN corregido a mano no se cuenta como cambio de banco (M-1)", async () => {
    // El extractor leyó mal el IBAN del primer documento y una persona lo arregló:
    // la segunda factura del mismo proveedor trae ese mismo IBAN, así que no ha cambiado nada.
    const primero = await doc(WS, { number: "R-1", iban: "CH4431999123000889012" });
    await corregir(primero, { number: "R-1", iban: "CH9300762011623852957" });
    expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
  });

  it("el último documento del proveedor tenía otro IBAN", async () => {
    await doc(WS, { number: "R-1", iban: "CH4431999123000889012" });
    expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(true);
  });

  it("mismo IBAN, aunque con espacios", async () => {
    await doc(WS, { number: "R-1", iban: "CH93 0076 2011 6238 5295 7" });
    expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
  });

  it("ignora los rechazados", async () => {
    await doc(WS, { number: "R-1", iban: "CH4431999123000889012" }, { status: "rechazado" });
    expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
  });

  it("ignora otros espacios y otros proveedores", async () => {
    await doc(WS2, { number: "R-1", iban: "CH4431999123000889012" });
    await doc(WS, { uid: "CHE-123.456.788", number: "R-1", iban: "CH4431999123000889012" });
    expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
  });

  it("sin IBAN en el documento actual no hay cambio", async () => {
    await doc(WS, { number: "R-1", iban: "CH4431999123000889012" });
    expect((await context(await doc(WS, { number: "R-2", iban: null })))?.iban_changed).toBe(false);
  });

  it("ejecución desconocida: sin filas", async () => {
    expect(await context(randomUUID())).toBeUndefined();
  });

  describe("tras la purga (M-2)", () => {
    // La purga de 90 días vacía extracted/reviewed (ADR-0005), así que el documento anterior
    // deja de servir como referencia; `supplier_last_iban` es lo único que sobrevive.
    it("el documento anterior se purgó: usa el último IBAN guardado para el proveedor", async () => {
      await server("select flowpilot.remember_supplier_iban($1, 'uid:109322551', $2, now())", [WS, "CH4431999123000889012"]);
      expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(true);
    });

    it("el IBAN guardado coincide: no hay cambio", async () => {
      await server("select flowpilot.remember_supplier_iban($1, 'uid:109322551', $2, now())", [WS, "CH9300762011623852957"]);
      expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
    });

    it("un documento anterior vigente manda sobre la tabla de respaldo", async () => {
      await doc(WS, { number: "R-1", iban: "CH9300762011623852957" });
      await server("select flowpilot.remember_supplier_iban($1, 'uid:109322551', $2, now())", [WS, "CH4431999123000889012"]);
      expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
    });

    it("la tabla de respaldo de otro espacio no cuenta", async () => {
      await server("select flowpilot.remember_supplier_iban($1, 'uid:109322551', $2, now())", [WS2, "CH4431999123000889012"]);
      expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
    });

    it("sin nada guardado para el proveedor no hay cambio", async () => {
      expect((await context(await doc(WS, { number: "R-2" })))?.iban_changed).toBe(false);
    });
  });
});

describe("save_validation", () => {
  it("guarda el resultado y cierra en revisión", async () => {
    const execution = await doc(WS, {});
    await readyToValidate(execution);
    expect(await save(execution)).toBe("finished");
    const { rows } = await db.query(
      "select d.validation, d.status, e.status as exec from flowpilot.documents d join flowpilot.executions e on e.document_id = d.id where e.id = $1",
      [execution],
    );
    expect(rows[0]).toEqual({ validation: result, status: "revision", exec: "completado" });
  });

  it("repetido no sobrescribe; intento antiguo no cambia nada", async () => {
    const execution = await doc(WS, {});
    await readyToValidate(execution);
    await save(execution);
    expect(await save(execution, 1, { ...result, auto_approvable: false })).toBe("duplicate");
    expect(await save(execution, 2)).toBe("stale");
    const { rows } = await db.query("select d.validation from flowpilot.documents d join flowpilot.executions e on e.document_id = d.id where e.id = $1", [execution]);
    expect(rows[0]?.validation).toEqual(result);
  });

  it("sin extract previo no guarda", async () => {
    const execution = await doc(WS, {});
    await server("select * from flowpilot.claim_jobs('w', 50, 900)");
    expect(await save(execution)).toBe("missing_extract");
    const { rows } = await db.query("select d.validation from flowpilot.documents d join flowpilot.executions e on e.document_id = d.id where e.id = $1", [execution]);
    expect(rows[0]?.validation).toBeNull();
  });

  it("rechaza un resultado que no es objeto", async () => {
    const execution = await doc(WS, {});
    await readyToValidate(execution);
    expect(await sqlState(() => save(execution, 1, ["x"]))).toBe("22023");
  });
});

describe("privilegios", () => {
  it.each([
    `select * from flowpilot.validation_context('${WS}')`,
    `select flowpilot.save_validation('${WS}', 1, '{}'::jsonb, 1)`,
  ])("un propietario no puede ejecutar: %s", async (sql) => {
    await as(db, owner, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });

  it("el propietario lee el resultado de sus documentos y no el de otro espacio", async () => {
    await doc(WS2, {});
    await as(db, owner, async () => {
      expect((await db.query("select validation from flowpilot.documents")).rows).toHaveLength(0);
    });
  });
});
