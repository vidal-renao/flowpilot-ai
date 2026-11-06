// © 2026 VIDAL ECOSYSTEM
// Migración 0008: borrador de extracción y registro de llamadas a la IA (spec 003, ADR-0009).
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000d1";
const EDITOR = "00000000-0000-4000-8000-0000000000d2";
const OTHER = "00000000-0000-4000-8000-0000000000d3";
const WS = "70000000-0000-4000-8000-000000000001";
const WS2 = "70000000-0000-4000-8000-000000000002";
const DENIED = "42501";

const db = new Client({ connectionString: testDatabaseUrl() });
const owner = { role: "authenticated", userId: OWNER } as const;
const editor = { role: "authenticated", userId: EDITOR } as const;
const other = { role: "authenticated", userId: OTHER } as const;
const draft = { provider: "simulated", schema_version: 1, invoice_number: { value: "R-1", confidence: 0.95 } };

async function server<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("set role service_role");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.query("reset role");
  }
}
const one = async (sql: string, params: unknown[]) => (await server<{ r: unknown }>(sql, params))[0]?.r;

const save = (execution: string, attempt: number, extracted: unknown = draft, confidence = 0.95) =>
  one("select flowpilot.save_extraction($1, $2, 'factura', $3::jsonb, $4) as r", [execution, attempt, JSON.stringify(extracted), confidence]);

const call = (execution: string, attempt: number, status = "ok", provider = "simulated") =>
  one("select flowpilot.record_ai_call($1, $2, $3, 'simulated-v1', 1200, 300, 0, 15, $4, null) as r", [execution, attempt, provider, status]);

async function running(): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "select flowpilot.ingest_document($1, $2, null, $3, 'factura.pdf', 1234, $4) as id",
    [randomUUID(), WS, OWNER, createHash("sha256").update(randomUUID()).digest("hex")],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("ingest sin id");
  await server("select * from flowpilot.claim_jobs('w', 50, 900)");
  return id;
}

async function document(execution: string) {
  const { rows } = await db.query<{ extracted: unknown; confidence: string | null; kind: string; status: string }>(
    "select d.extracted, d.confidence, d.kind, d.status from flowpilot.documents d join flowpilot.executions e on e.document_id = d.id where e.id = $1",
    [execution],
  );
  return rows[0];
}

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'o@t.l'),($2,'e@t.l'),($3,'x@t.l')", [OWNER, EDITOR, OTHER]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1,'Muster AG',$2),($3,'Otra GmbH',$4)", [WS, OWNER, WS2, OTHER]);
  await db.query(
    "insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($1,$3,'editor'),($4,$5,'owner')",
    [WS, OWNER, EDITOR, WS2, OTHER],
  );
});

beforeEach(async () => {
  await db.query("delete from flowpilot.documents");
});

afterAll(async () => {
  await db.end();
});

describe("save_extraction", () => {
  it("guarda borrador, confianza, tipo y el paso extract", async () => {
    const execution = await running();
    expect(await save(execution, 1)).toBe("recorded");
    expect(await document(execution)).toEqual({ extracted: draft, confidence: "0.950", kind: "factura", status: "extrayendo" });
    const { rows } = await db.query("select step, status from flowpilot.execution_steps where execution_id = $1", [execution]);
    expect(rows).toEqual([{ step: "extract", status: "ok" }]);
  });

  it("permite terminar en revisión después", async () => {
    const execution = await running();
    await save(execution, 1);
    expect(await one("select flowpilot.finish_for_review($1, 1, 5) as r", [execution])).toBe("finished");
    expect((await document(execution))?.status).toBe("revision");
  });

  it("repetido no sobrescribe", async () => {
    const execution = await running();
    await save(execution, 1);
    expect(await save(execution, 1, { ...draft, invoice_number: { value: "OTRO", confidence: 1 } }, 0.5)).toBe("duplicate");
    expect((await document(execution))?.extracted).toEqual(draft);
  });

  it("un intento antiguo no cambia nada", async () => {
    const execution = await running();
    expect(await save(execution, 2)).toBe("stale");
    expect((await document(execution))?.extracted).toBeNull();
  });

  it("rechaza un borrador que no es objeto y una confianza fuera de rango", async () => {
    const execution = await running();
    expect(await sqlState(() => save(execution, 1, ["x"]))).toBe("22023");
    expect(await sqlState(() => save(execution, 1, draft, 1.5))).toBe("22023");
    expect((await document(execution))?.extracted).toBeNull();
  });
});

describe("record_ai_call", () => {
  it("toma el espacio de la ejecución", async () => {
    const execution = await running();
    expect(await call(execution, 1)).toBe(true);
    const { rows } = await db.query("select workspace_id, provider, status, input_tokens from flowpilot.ai_calls where execution_id = $1", [execution]);
    expect(rows).toEqual([{ workspace_id: WS, provider: "simulated", status: "ok", input_tokens: 1200 }]);
  });

  it("registra un bloqueo por consentimiento", async () => {
    const execution = await running();
    expect(await call(execution, 1, "blocked_no_consent", "openai")).toBe(true);
  });

  it("ejecución desconocida: no registra", async () => {
    expect(await call(randomUUID(), 1)).toBe(false);
  });

  it.each([
    ["estado", "inventado", "simulated"],
    ["proveedor", "ok", "otro"],
  ])("rechaza un %s fuera de la lista", async (_name, status, provider) => {
    const execution = await running();
    expect(await sqlState(() => call(execution, 1, status, provider))).toBe("23514");
  });

  it("no tiene columnas para texto ni datos del documento", async () => {
    const { rows } = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'flowpilot' and table_name = 'ai_calls' order by ordinal_position",
    );
    expect(rows.map((r) => r.column_name)).toEqual([
      "id", "workspace_id", "execution_id", "attempt", "provider", "model", "input_tokens", "output_tokens",
      "cost_usd", "duration_ms", "status", "error_code", "created_at",
    ]);
  });
});

describe("aislamiento y privilegios", () => {
  it("el propietario lee las llamadas de su espacio; el editor y otro espacio no", async () => {
    const execution = await running();
    await call(execution, 1);
    await as(db, owner, async () => {
      expect((await db.query("select 1 from flowpilot.ai_calls")).rows).toHaveLength(1);
    });
    await as(db, editor, async () => {
      expect((await db.query("select 1 from flowpilot.ai_calls")).rows).toHaveLength(0);
    });
    await as(db, other, async () => {
      expect((await db.query("select 1 from flowpilot.ai_calls")).rows).toHaveLength(0);
    });
  });

  it("anon no lee y nadie escribe desde el cliente", async () => {
    const execution = await running();
    await as(db, { role: "anon" }, async () => {
      expect(await sqlState(() => db.query("select 1 from flowpilot.ai_calls"))).toBe(DENIED);
    });
    await as(db, owner, async () => {
      expect(
        await sqlState(() =>
          db.query("insert into flowpilot.ai_calls (workspace_id, execution_id, attempt, provider, model, status) values ($1,$2,1,'simulated','x','ok')", [WS, execution]),
        ),
      ).toBe(DENIED);
    });
  });

  it.each([
    `select flowpilot.save_extraction('${WS}', 1, 'factura', '{}'::jsonb, 0.9)`,
    `select flowpilot.record_ai_call('${WS}', 1, 'simulated', 'x', 0, 0, 0, 0, 'ok', null)`,
  ])("un propietario no puede ejecutar: %s", async (sql) => {
    await as(db, owner, async () => {
      expect(await sqlState(() => db.query(sql))).toBe(DENIED);
    });
  });
});
