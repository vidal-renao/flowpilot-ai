// © 2026 VIDAL ECOSYSTEM
// Migración 0011: purga por retención (ADR-0005, bloque B9).
// Escritos antes de la migración: un borrado es irreversible y tiene que estar probado antes de existir.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-00000000a001";
const OTHER = "00000000-0000-4000-8000-00000000a002";
const WS = "a0000000-0000-4000-8000-000000000001"; // retención 90 días (por defecto)
const WS_LARGO = "a0000000-0000-4000-8000-000000000002"; // retención 365 días
const DENIED = "42501";

const db = new Client({ connectionString: testDatabaseUrl() });

const draft = {
  supplier_name: { value: "Muster Elektro AG", confidence: 0.95 },
  invoice_number: { value: "R-1", confidence: 0.95 },
  iban: { value: "CH9300762011623852957", confidence: 0.95 },
  total_amount: { value: 1081, confidence: 0.95 },
};
const validation = { schema_version: 1, auto_approvable: true, rules: [] };

async function server<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("set role service_role");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.query("reset role");
  }
}

type PurgeSummary = {
  dryRun: boolean;
  documentsCleared: number;
  executionsDeleted: number;
  storage: { workspaceId: string; documentId: string; path: string }[];
};

const purge = async (args: { workspace?: string | null; limit?: number; dryRun?: boolean } = {}): Promise<PurgeSummary> => {
  const rows = await server<{ s: PurgeSummary }>("select flowpilot.purge_expired($1, $2, $3) as s", [
    args.workspace ?? null,
    args.limit ?? 500,
    args.dryRun ?? false,
  ]);
  const summary = rows[0]?.s;
  if (!summary) throw new Error("purge_expired sin resultado");
  return summary;
};

const markStorage = async (ids: string[]): Promise<number> =>
  Number((await server<{ n: number }>("select flowpilot.mark_storage_purged($1::uuid[]) as n", [ids]))[0]?.n ?? -1);

type DocRow = {
  extracted: unknown;
  reviewed: unknown;
  validation: unknown;
  confidence: string | null;
  purged_at: string | null;
  storage_purged_at: string | null;
  original_name: string;
  size_bytes: number;
  sha256: string;
  status: string;
  storage_path: string;
};

const readDoc = async (id: string): Promise<DocRow> => {
  const { rows } = await db.query<DocRow>("select * from flowpilot.documents where id = $1", [id]);
  const row = rows[0];
  if (!row) throw new Error("documento no encontrado");
  return row;
};

/**
 * Documento terminal con datos extraídos, revisado hace `daysAgo` días.
 * Devuelve el id del documento y el de su ejecución.
 */
async function doc(opts: {
  ws?: string;
  daysAgo?: number;
  status?: "aprobado" | "rechazado" | "revision" | "fallido";
  withData?: boolean;
}): Promise<{ id: string; execution: string }> {
  const ws = opts.ws ?? WS;
  const id = randomUUID();
  const { rows } = await db.query<{ id: string }>(
    "select flowpilot.ingest_document($1, $2, null, $3, 'factura.pdf', 1234, $4) as id",
    [id, ws, ws === WS ? OWNER : OTHER, createHash("sha256").update(randomUUID()).digest("hex")],
  );
  const execution = rows[0]?.id;
  if (!execution) throw new Error("ingest_document sin ejecución");
  const days = opts.daysAgo ?? 0;
  await db.query(
    `update flowpilot.documents
        set status = $2::flowpilot.document_status,
            extracted = case when $3 then $4::jsonb else null end,
            reviewed = case when $3 then $4::jsonb else null end,
            validation = case when $3 then $5::jsonb else null end,
            confidence = case when $3 then 0.95 else null end,
            reviewed_at = now() - make_interval(days => $6::int),
            updated_at = now() - make_interval(days => $6::int),
            created_at = now() - make_interval(days => $6::int)
      where id = $1`,
    [id, opts.status ?? "aprobado", opts.withData ?? true, JSON.stringify(draft), JSON.stringify(validation), days],
  );
  return { id, execution };
}

/** Deja la ejecución en un estado y con una antigüedad dadas, sin trabajo pendiente. */
async function ageExecution(execution: string, opts: { daysAgo: number; status: string; job?: "done" | "pending" | "none" }): Promise<void> {
  await db.query("update flowpilot.executions set status = $2::flowpilot.execution_status, created_at = now() - make_interval(days => $3::int) where id = $1", [
    execution,
    opts.status,
    opts.daysAgo,
  ]);
  if (opts.job === "none") {
    await db.query("delete from flowpilot.jobs where execution_id = $1", [execution]);
  } else {
    await db.query("update flowpilot.jobs set status = $2::flowpilot.job_status where execution_id = $1", [execution, opts.job ?? "done"]);
  }
}

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'o@t.l'),($2,'x@t.l')", [OWNER, OTHER]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by, retention_days) values ($1,'Muster AG',$2,90),($3,'Lang GmbH',$4,365)", [
    WS,
    OWNER,
    WS_LARGO,
    OTHER,
  ]);
  await db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($3,$4,'owner')", [
    WS,
    OWNER,
    WS_LARGO,
    OTHER,
  ]);
});

// `audit_log` es solo inserción: no se puede limpiar entre tests (y eso también se prueba).
const auditCount = async (action: string): Promise<number> =>
  Number((await db.query<{ n: string }>("select count(*) as n from flowpilot.audit_log where action = $1", [action])).rows[0]?.n ?? -1);

beforeEach(async () => {
  await db.query("delete from flowpilot.documents");
});

afterAll(async () => {
  await db.end();
});

describe("privilegios: la purga solo la ejecuta service_role", () => {
  it("borra también el embedding del documento purgado y deja los de los vigentes", async () => {
    const viejo = await doc({ daysAgo: 200 });
    const reciente = await doc({ daysAgo: 5 });
    const vector = `[${Array.from({ length: 384 }, (_, i) => (i % 7) / 7).join(",")}]`;
    for (const d of [viejo, reciente]) {
      await server("select flowpilot.save_embedding($1, $2, $3::extensions.vector, $4)", [
        d.id,
        "Muster Elektro AG",
        vector,
        "gte-small",
      ]);
    }

    await purge({ dryRun: false });

    const quedan = await server<{ document_id: string }>("select document_id from flowpilot.document_embeddings");
    expect(quedan.map((r) => r.document_id)).toEqual([reciente.id]);
  });

  it("anon no puede ejecutar purge_expired", async () => {
    const code = await as(db, { role: "anon" }, () => sqlState(() => db.query("select flowpilot.purge_expired(null, 10, true)")));
    expect(code).toBe(DENIED);
  });

  it("authenticated no puede ejecutar purge_expired, ni siendo propietario", async () => {
    const code = await as(db, { role: "authenticated", userId: OWNER }, () =>
      sqlState(() => db.query("select flowpilot.purge_expired(null, 10, true)")),
    );
    expect(code).toBe(DENIED);
  });

  it("authenticated no puede ejecutar mark_storage_purged ni retention_candidates", async () => {
    // Cada uno en su transacción: la primera excepción abortaría la siguiente consulta.
    const mark = await as(db, { role: "authenticated", userId: OWNER }, () =>
      sqlState(() => db.query("select flowpilot.mark_storage_purged('{}'::uuid[])")),
    );
    const candidates = await as(db, { role: "authenticated", userId: OWNER }, () =>
      sqlState(() => db.query("select * from flowpilot.retention_candidates(null, 10)")),
    );
    const executions = await as(db, { role: "authenticated", userId: OWNER }, () =>
      sqlState(() => db.query("select * from flowpilot.retention_expired_executions(null, 10)")),
    );
    expect([mark, candidates, executions]).toEqual([DENIED, DENIED, DENIED]);
  });

  it("service_role sí puede", async () => {
    await expect(purge({ dryRun: true })).resolves.toMatchObject({ dryRun: true });
  });
});

describe("plazo de retención", () => {
  it("no borra nada de un documento dentro del plazo", async () => {
    const { id } = await doc({ daysAgo: 89 });
    const summary = await purge();
    expect(summary.documentsCleared).toBe(0);
    expect(summary.storage).toEqual([]);
    const row = await readDoc(id);
    expect(row.extracted).not.toBeNull();
    expect(row.purged_at).toBeNull();
  });

  it("vacía los datos de un documento fuera del plazo y conserva los metadatos", async () => {
    const { id } = await doc({ daysAgo: 91 });
    const summary = await purge();
    expect(summary.documentsCleared).toBe(1);

    const row = await readDoc(id);
    expect(row.extracted).toBeNull();
    expect(row.reviewed).toBeNull();
    expect(row.validation).toBeNull();
    expect(row.confidence).toBeNull();
    expect(row.purged_at).not.toBeNull();
    // Metadatos: siguen ahí (ADR-0005: «se vacían; quedan metadatos»).
    expect(row.original_name).toBe("factura.pdf");
    expect(row.size_bytes).toBe(1234);
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.status).toBe("aprobado");
  });

  it("también purga lo rechazado", async () => {
    await doc({ daysAgo: 100, status: "rechazado" });
    expect((await purge()).documentsCleared).toBe(1);
  });

  it("respeta el retention_days propio de cada espacio", async () => {
    const corto = await doc({ ws: WS, daysAgo: 100 });
    const largo = await doc({ ws: WS_LARGO, daysAgo: 100 });

    const summary = await purge();
    expect(summary.documentsCleared).toBe(1);
    expect((await readDoc(corto.id)).extracted).toBeNull();
    expect((await readDoc(largo.id)).extracted).not.toBeNull();
  });

  it("no toca documentos que siguen en revisión ni fallidos, por viejos que sean", async () => {
    const revision = await doc({ daysAgo: 400, status: "revision" });
    const fallido = await doc({ daysAgo: 400, status: "fallido" });

    const summary = await purge();
    expect(summary.documentsCleared).toBe(0);
    expect((await readDoc(revision.id)).extracted).not.toBeNull();
    expect((await readDoc(fallido.id)).extracted).not.toBeNull();
  });

  it("solo purga el espacio indicado cuando se le pasa uno", async () => {
    const a = await doc({ ws: WS, daysAgo: 100 });
    await db.query("update flowpilot.workspaces set retention_days = 30 where id = $1", [WS_LARGO]);
    const b = await doc({ ws: WS_LARGO, daysAgo: 100 });

    expect((await purge({ workspace: WS })).documentsCleared).toBe(1);
    expect((await readDoc(a.id)).extracted).toBeNull();
    expect((await readDoc(b.id)).extracted).not.toBeNull();
    await db.query("update flowpilot.workspaces set retention_days = 365 where id = $1", [WS_LARGO]);
  });

  it("es idempotente: la segunda pasada no vuelve a contar el mismo documento", async () => {
    await doc({ daysAgo: 100 });
    expect((await purge()).documentsCleared).toBe(1);
    expect((await purge()).documentsCleared).toBe(0);
  });
});

describe("prueba en seco", () => {
  it("cuenta lo que borraría y no cambia nada", async () => {
    const { id, execution } = await doc({ daysAgo: 100 });
    await ageExecution(execution, { daysAgo: 400, status: "completado" });

    const summary = await purge({ dryRun: true });
    expect(summary).toMatchObject({ dryRun: true, documentsCleared: 1, executionsDeleted: 1 });
    expect(summary.storage).toHaveLength(1);

    const row = await readDoc(id);
    expect(row.extracted).not.toBeNull();
    expect(row.purged_at).toBeNull();
    const { rows } = await db.query("select 1 from flowpilot.executions where id = $1", [execution]);
    expect(rows).toHaveLength(1);
  });
});

describe("objetos de Storage", () => {
  it("devuelve la ruta del PDF a borrar y deja de devolverla al marcarla", async () => {
    const { id } = await doc({ daysAgo: 100 });
    const summary = await purge();
    expect(summary.storage).toEqual([{ workspaceId: WS, documentId: id, path: `${WS}/${id}.pdf` }]);

    expect(await markStorage([id])).toBe(1);
    expect((await readDoc(id)).storage_purged_at).not.toBeNull();

    // Una pasada posterior ya no pide borrar ese objeto.
    expect((await purge()).storage).toEqual([]);
    // Y marcarlo otra vez no cuenta.
    expect(await markStorage([id])).toBe(0);
  });

  it("no marca un documento que todavía está dentro del plazo", async () => {
    const { id } = await doc({ daysAgo: 10 });
    expect(await markStorage([id])).toBe(0);
    expect((await readDoc(id)).storage_purged_at).toBeNull();
  });
});

describe("ejecuciones y pasos a los 12 meses", () => {
  it("borra las ejecuciones terminales de más de 12 meses con sus pasos y llamadas de IA", async () => {
    const { execution } = await doc({ daysAgo: 400 });
    await server("select flowpilot.record_step($1, 1, 'extract', 'ok', 10, null)", [execution]).catch(() => undefined);
    await db.query(
      "insert into flowpilot.execution_steps (execution_id, workspace_id, step, status) values ($1, $2, 'validate', 'ok')",
      [execution, WS],
    );
    await db.query(
      "insert into flowpilot.ai_calls (workspace_id, execution_id, attempt, provider, model, status) values ($1,$2,1,'simulated','sim-1','ok')",
      [WS, execution],
    );
    await ageExecution(execution, { daysAgo: 400, status: "completado" });

    expect((await purge()).executionsDeleted).toBe(1);
    const steps = await db.query("select 1 from flowpilot.execution_steps where execution_id = $1", [execution]);
    const calls = await db.query("select 1 from flowpilot.ai_calls where execution_id = $1", [execution]);
    expect(steps.rows).toHaveLength(0);
    expect(calls.rows).toHaveLength(0);
  });

  it("no borra ejecuciones de menos de 12 meses", async () => {
    const { execution } = await doc({ daysAgo: 300 });
    await ageExecution(execution, { daysAgo: 300, status: "completado" });
    expect((await purge()).executionsDeleted).toBe(0);
  });

  it("no borra una ejecución en cola o en curso, por vieja que sea", async () => {
    const a = await doc({ daysAgo: 400 });
    await ageExecution(a.execution, { daysAgo: 400, status: "en_cola" });
    const b = await doc({ daysAgo: 400 });
    await ageExecution(b.execution, { daysAgo: 400, status: "en_curso" });

    expect((await purge()).executionsDeleted).toBe(0);
  });

  it("no borra una ejecución con un trabajo pendiente o en marcha", async () => {
    const { execution } = await doc({ daysAgo: 400 });
    await ageExecution(execution, { daysAgo: 400, status: "fallido", job: "pending" });
    expect((await purge()).executionsDeleted).toBe(0);

    await db.query("update flowpilot.jobs set status = 'running' where execution_id = $1", [execution]);
    expect((await purge()).executionsDeleted).toBe(0);

    await db.query("update flowpilot.jobs set status = 'failed' where execution_id = $1", [execution]);
    expect((await purge()).executionsDeleted).toBe(1);
  });

  it("el documento sobrevive al borrado de sus ejecuciones", async () => {
    const { id, execution } = await doc({ daysAgo: 400 });
    await ageExecution(execution, { daysAgo: 400, status: "completado" });
    await purge();
    await expect(readDoc(id)).resolves.toMatchObject({ original_name: "factura.pdf" });
  });
});

describe("auditoría", () => {
  it("escribe una entrada por lote y por espacio, y no borra nada de audit_log", async () => {
    await db.query(
      "insert into flowpilot.audit_log (workspace_id, action, target_type, target_id, created_at) values ($1,'document.approved','document','x', now() - interval '400 days')",
      [WS],
    );
    await doc({ daysAgo: 100 });
    const before = await auditCount("retention.purged");

    await purge();
    const { rows } = await db.query<{ details: Record<string, unknown> }>(
      "select details from flowpilot.audit_log where workspace_id = $1 and action = 'retention.purged' order by id desc limit 1",
      [WS],
    );
    expect(await auditCount("retention.purged")).toBe(before + 1);
    expect(rows[0]?.details).toMatchObject({ documents: 1 });

    // La fila vieja de auditoría sigue ahí: audit_log es solo inserción (constitución §5.3).
    const old = await db.query("select 1 from flowpilot.audit_log where created_at < now() - interval '365 days'", []);
    expect(old.rows).toHaveLength(1);
  });

  it("la prueba en seco no escribe auditoría", async () => {
    await doc({ daysAgo: 100 });
    const before = await auditCount("retention.purged");
    await purge({ dryRun: true });
    expect(await auditCount("retention.purged")).toBe(before);
  });

  it("audit_log sigue blindado contra el borrado incluso para service_role", async () => {
    await db.query("insert into flowpilot.audit_log (workspace_id, action, target_type, target_id) values ($1,'document.approved','document','y')", [WS]);
    const code = await sqlState(() => server("delete from flowpilot.audit_log"));
    expect(code).toBe(DENIED);
  });
});

describe("límite por pasada", () => {
  it("nunca purga más documentos que el límite pedido", async () => {
    await doc({ daysAgo: 100 });
    await doc({ daysAgo: 101 });
    await doc({ daysAgo: 102 });

    expect((await purge({ limit: 2 })).documentsCleared).toBe(2);
    expect((await purge({ limit: 2 })).documentsCleared).toBe(1);
  });
});
