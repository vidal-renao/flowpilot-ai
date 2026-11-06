// © 2026 VIDAL ECOSYSTEM
// Migración 0007: cola, intentos, pasos y fallos (spec 002, ADR-0008).
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000c1";
const OTHER = "00000000-0000-4000-8000-0000000000c2";
const WS = "50000000-0000-4000-8000-000000000001";
const WS2 = "50000000-0000-4000-8000-000000000002";
const DENIED = "42501";

const db = new Client({ connectionString: testDatabaseUrl() });
const db2 = new Client({ connectionString: testDatabaseUrl() });
const owner = { role: "authenticated", userId: OWNER } as const;
const other = { role: "authenticated", userId: OTHER } as const;

type Claimed = { job_id: string; execution_id: string; attempt: number };
type Row = { job: string; execution: string; document: string; attempts: number; last_error: string | null; wait: number; locked_by: string | null };

async function server<T extends object>(client: Client, sql: string, params: unknown[] = []): Promise<T[]> {
  await client.query("set role service_role");
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.query("reset role");
  }
}

const claim = (client: Client = db, limit = 5) =>
  server<Claimed>(client, "select * from flowpilot.claim_jobs('worker-1', $1, 900)", [limit]);
const release = async (job: string, attempt: number) =>
  (await server<{ ok: boolean }>(db, "select flowpilot.release_job($1, $2) as ok", [job, attempt]))[0]?.ok;
const step = async (execution: string, attempt: number, name = "extract") =>
  (await server<{ r: string }>(db, "select flowpilot.record_step($1, $2, $3, 'ok', 12, null) as r", [execution, attempt, name]))[0]?.r;
const finish = async (execution: string, attempt: number) =>
  (await server<{ r: string }>(db, "select flowpilot.finish_for_review($1, $2, 8) as r", [execution, attempt]))[0]?.r;
const fail = async (execution: string, attempt: number, code = "extract_failed") =>
  (await server<{ r: string }>(db, "select flowpilot.fail_attempt($1, $2, 'extract', $3) as r", [execution, attempt, code]))[0]?.r;

async function ingest(): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "select flowpilot.ingest_document($1, $2, null, $3, 'factura.pdf', 1234, $4) as id",
    [randomUUID(), WS, OWNER, createHash("sha256").update(randomUUID()).digest("hex")],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("ingest sin id");
  return id;
}

async function state(execution: string): Promise<Row> {
  const { rows } = await db.query<Row>(
    `select j.status as job, e.status as execution, d.status as document, j.attempts, e.last_error, j.locked_by,
            extract(epoch from j.run_after - now())::float as wait
       from flowpilot.jobs j
       join flowpilot.executions e on e.id = j.execution_id
       join flowpilot.documents d on d.id = e.document_id
      where j.execution_id = $1`,
    [execution],
  );
  const row = rows[0];
  if (!row) throw new Error("sin fila");
  return row;
}

async function claimed(execution: string): Promise<number> {
  await db.query("update flowpilot.jobs set run_after = now() - interval '1 second' where execution_id = $1 and status = 'pending'", [execution]);
  const row = (await claim()).find((c) => c.execution_id === execution);
  if (!row) throw new Error("no reclamado");
  return row.attempt;
}

beforeAll(async () => {
  await db.connect();
  await db2.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'o@t.l'),($2,'x@t.l')", [OWNER, OTHER]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1,'Muster AG',$2),($3,'Otra GmbH',$4)", [WS, OWNER, WS2, OTHER]);
  await db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($3,$4,'owner')", [WS, OWNER, WS2, OTHER]);
});

beforeEach(async () => {
  await db.query("delete from flowpilot.documents");
});

afterAll(async () => {
  await db.end();
  await db2.end();
});

describe("claim_jobs", () => {
  it("reclama un job vencido y deja los estados en curso", async () => {
    const execution = await ingest();
    const [row] = await claim();
    expect(row).toMatchObject({ execution_id: execution, attempt: 1 });
    expect(await state(execution)).toMatchObject({ job: "running", execution: "en_curso", document: "extrayendo", attempts: 1, locked_by: "worker-1" });
  });

  it("sin jobs devuelve vacío", async () => {
    expect(await claim()).toEqual([]);
  });

  it("respeta el lote y no reclama jobs con espera futura", async () => {
    await ingest();
    await ingest();
    const later = await ingest();
    await db.query("update flowpilot.jobs set run_after = now() + interval '1 hour' where execution_id = $1", [later]);
    const rows = await claim(db, 1);
    expect(rows).toHaveLength(1);
    expect((await claim()).map((r) => r.execution_id)).not.toContain(later);
  });

  it("dos reclamaciones simultáneas nunca obtienen el mismo job", async () => {
    for (let i = 0; i < 12; i++) await ingest();
    const [one, two] = await Promise.all([claim(db, 8), claim(db2, 8)]);
    const ids = [...(one ?? []), ...(two ?? [])].map((r) => r.job_id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
  });
});

describe("claim_jobs con una fila bloqueada", () => {
  it("salta la fila bloqueada sin esperar", async () => {
    const locked = await ingest();
    const free = await ingest();
    await db2.query("begin");
    try {
      await db2.query("select 1 from flowpilot.jobs where execution_id = $1 for update", [locked]);
      const rows = await claim();
      expect(rows.map((r) => r.execution_id)).toEqual([free]);
    } finally {
      await db2.query("rollback");
    }
  }, 3000);
});

describe("release_job", () => {
  it("devuelve el job sin consumir intento y espera 60 s", async () => {
    const execution = await ingest();
    const [row] = await claim();
    expect(await release(row?.job_id ?? "0", 1)).toBe(true);
    const after = await state(execution);
    expect(after).toMatchObject({ job: "pending", execution: "en_cola", document: "recibido", attempts: 0, locked_by: null });
    expect(after.wait).toBeGreaterThan(55);
    expect(after.wait).toBeLessThan(65);
  });

  it("n8n caído durante muchos ciclos no agota intentos", async () => {
    const execution = await ingest();
    for (let i = 0; i < 6; i++) {
      await db.query("update flowpilot.jobs set run_after = now() - interval '1 second' where execution_id = $1", [execution]);
      const [row] = await claim();
      expect(row?.attempt).toBe(1);
      await release(row?.job_id ?? "0", 1);
    }
    expect(await state(execution)).toMatchObject({ job: "pending", attempts: 0 });
  });

  it("un intento distinto o un job ya liberado no cambian nada", async () => {
    await ingest();
    const [row] = await claim();
    expect(await release(row?.job_id ?? "0", 9)).toBe(false);
    expect(await release(row?.job_id ?? "0", 1)).toBe(true);
    expect(await release(row?.job_id ?? "0", 1)).toBe(false);
  });
});

describe("record_step y finish_for_review", () => {
  it("un paso repetido no duplica la fila", async () => {
    const execution = await ingest();
    await claimed(execution);
    expect(await step(execution, 1)).toBe("recorded");
    expect(await step(execution, 1)).toBe("duplicate");
    const { rows } = await db.query("select 1 from flowpilot.execution_steps where execution_id = $1", [execution]);
    expect(rows).toHaveLength(1);
  });

  it("rechaza un intento que no es el vigente", async () => {
    const execution = await ingest();
    await claimed(execution);
    expect(await step(execution, 2)).toBe("stale");
    const { rows } = await db.query("select 1 from flowpilot.execution_steps where execution_id = $1", [execution]);
    expect(rows).toHaveLength(0);
  });

  it("sin extract previo no termina", async () => {
    const execution = await ingest();
    await claimed(execution);
    expect(await finish(execution, 1)).toBe("missing_extract");
    expect(await state(execution)).toMatchObject({ job: "running", document: "extrayendo" });
  });

  it("termina en revisión sin escribir datos extraídos y es idempotente", async () => {
    const execution = await ingest();
    await claimed(execution);
    await step(execution, 1);
    expect(await finish(execution, 1)).toBe("finished");
    expect(await finish(execution, 1)).toBe("duplicate");
    expect(await state(execution)).toMatchObject({ job: "done", execution: "completado", document: "revision" });
    const { rows } = await db.query<{ extracted: unknown; confidence: unknown; steps: string }>(
      `select d.extracted, d.confidence, (select count(*) from flowpilot.execution_steps s where s.execution_id = e.id) as steps
         from flowpilot.executions e join flowpilot.documents d on d.id = e.document_id where e.id = $1`,
      [execution],
    );
    expect(rows[0]).toEqual({ extracted: null, confidence: null, steps: "2" });
  });
});

describe("fail_attempt", () => {
  it("reintenta a 1, 5 y 30 min y falla en el cuarto intento", async () => {
    const execution = await ingest();
    for (const [attempt, seconds] of [[1, 60], [2, 300], [3, 1800]] as const) {
      expect(await claimed(execution)).toBe(attempt);
      expect(await fail(execution, attempt)).toBe("retry");
      const after = await state(execution);
      expect(after).toMatchObject({ job: "pending", execution: "en_cola", document: "recibido", last_error: "extract_failed" });
      expect(Math.abs(after.wait - seconds)).toBeLessThan(5);
    }
    expect(await claimed(execution)).toBe(4);
    expect(await fail(execution, 4)).toBe("failed");
    expect(await state(execution)).toMatchObject({ job: "failed", execution: "fallido", document: "fallido", attempts: 4 });
    const { rows } = await db.query("select 1 from flowpilot.audit_log where action = 'execution.failed' and target_id = $1", [execution]);
    expect(rows).toHaveLength(1);
  });

  it("dos avisos del mismo intento cuentan como uno", async () => {
    const execution = await ingest();
    await claimed(execution);
    expect(await fail(execution, 1)).toBe("retry");
    expect(await fail(execution, 1)).toBe("duplicate");
    expect(await state(execution)).toMatchObject({ attempts: 1, job: "pending" });
  });

  it("un aviso retrasado no pisa el intento nuevo", async () => {
    const execution = await ingest();
    await claimed(execution);
    await fail(execution, 1);
    await claimed(execution);
    expect(await fail(execution, 1)).toBe("stale");
    expect(await state(execution)).toMatchObject({ job: "running", attempts: 2 });
  });

  it("no acepta códigos fuera de la lista", async () => {
    const execution = await ingest();
    await claimed(execution);
    expect(await sqlState(() => fail(execution, 1, "texto libre con datos"))).toBe("22023");
  });
});

describe("bloqueos caducados", () => {
  it("cuentan como fallo con lock_timeout y programan el reintento", async () => {
    const execution = await ingest();
    await claimed(execution);
    await db.query("update flowpilot.jobs set locked_at = now() - interval '16 minutes' where execution_id = $1", [execution]);
    expect(await claim()).toEqual([]);
    const after = await state(execution);
    expect(after).toMatchObject({ job: "pending", last_error: "lock_timeout", attempts: 1 });
    expect(Math.abs(after.wait - 60)).toBeLessThan(5);
  });

  it("un bloqueo vigente no se toca", async () => {
    const execution = await ingest();
    await claimed(execution);
    await claim();
    expect(await state(execution)).toMatchObject({ job: "running", attempts: 1 });
  });

  it("en el último intento pasa a fallido", async () => {
    const execution = await ingest();
    await claimed(execution);
    await db.query("update flowpilot.jobs set attempts = 4, locked_at = now() - interval '16 minutes' where execution_id = $1", [execution]);
    await db.query("update flowpilot.executions set attempt = 4 where id = $1", [execution]);
    await claim();
    expect(await state(execution)).toMatchObject({ job: "failed", execution: "fallido", document: "fallido", last_error: "lock_timeout" });
  });
});

describe("aislamiento y privilegios", () => {
  const CALLS = [
    "select * from flowpilot.claim_jobs('x', 1, 900)",
    "select flowpilot.release_job(1, 1)",
    `select flowpilot.record_step('${WS}', 1, 'extract', 'ok', 1, null)`,
    `select flowpilot.finish_for_review('${WS}', 1, 1)`,
    `select flowpilot.fail_attempt('${WS}', 1, 'extract', 'extract_failed')`,
  ];

  it.each(CALLS)("anon no puede ejecutar: %s", async (sql) => {
    await as(db, { role: "anon" }, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });

  it.each(CALLS)("un propietario tampoco puede ejecutar: %s", async (sql) => {
    await as(db, owner, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });

  it("los pasos solo los ve un miembro del espacio", async () => {
    const execution = await ingest();
    await claimed(execution);
    await step(execution, 1);
    await as(db, owner, async () => {
      const { rows } = await db.query("select attempt from flowpilot.execution_steps where execution_id = $1", [execution]);
      expect(rows).toEqual([{ attempt: 1 }]);
    });
    await as(db, other, async () => {
      const { rows } = await db.query("select 1 from flowpilot.execution_steps where execution_id = $1", [execution]);
      expect(rows).toHaveLength(0);
    });
  });

  it("un cliente no puede escribir pasos", async () => {
    const execution = await ingest();
    await as(db, owner, async () => {
      expect(await sqlState(() => db.query("insert into flowpilot.execution_steps (execution_id, workspace_id, step, status) values ($1,$2,'extract','ok')", [execution, WS]))).toBe(DENIED);
    });
  });
});
