// © 2026 VIDAL ECOSYSTEM
// Migración 0006: fuentes, documentos, ejecuciones, cola y protección del webhook.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000b1";
const EDITOR = "00000000-0000-4000-8000-0000000000b2";
const REVIEWER = "00000000-0000-4000-8000-0000000000b3";
const OTHER = "00000000-0000-4000-8000-0000000000b4";
const WS = "30000000-0000-4000-8000-000000000001";
const WS2 = "30000000-0000-4000-8000-000000000002";
const SOURCE = "40000000-0000-4000-8000-000000000001";
const CIPHER = "v1:" + "A".repeat(60);

const DENIED = "42501";

const db = new Client({ connectionString: testDatabaseUrl() });
const owner = { role: "authenticated", userId: OWNER } as const;
const editor = { role: "authenticated", userId: EDITOR } as const;
const reviewer = { role: "authenticated", userId: REVIEWER } as const;
const other = { role: "authenticated", userId: OTHER } as const;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Ejecuta como service_role (el servidor) dentro de una transacción que se deshace. */
async function asServer<T>(fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query("set local role service_role");
    return await fn();
  } finally {
    await db.query("rollback");
  }
}

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query(
    "insert into auth.users (id, email) values ($1,'o@t.l'),($2,'e@t.l'),($3,'r@t.l'),($4,'x@t.l')",
    [OWNER, EDITOR, REVIEWER, OTHER],
  );
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1,'Muster AG',$2),($3,'Otra GmbH',$4)", [WS, OWNER, WS2, OTHER]);
  await db.query(
    "insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($1,$3,'editor'),($1,$4,'reviewer'),($5,$6,'owner')",
    [WS, OWNER, EDITOR, REVIEWER, WS2, OTHER],
  );
  await db.query("insert into flowpilot.sources (id, workspace_id, name, secret_ciphertext) values ($1,$2,'ERP',$3)", [SOURCE, WS, CIPHER]);
  // Un documento ya ingerido para las pruebas de lectura
  await db.query("select flowpilot.ingest_document($1,$2,$3,null,'factura.pdf',1234,$4)", [randomUUID(), WS, SOURCE, sha("a")]);
});

afterAll(async () => {
  await db.end();
});

describe("fuentes (webhooks)", () => {
  it("el propietario crea una fuente y queda auditada; editor y revisor no pueden", async () => {
    await as(db, owner, async () => {
      await db.query("insert into flowpilot.sources (workspace_id, name, secret_ciphertext) values ($1,'Shop',$2)", [WS, CIPHER]);
      const { rows } = await db.query("select count(*)::int n from flowpilot.audit_log where action = 'source.created'");
      expect(rows[0]?.n).toBeGreaterThan(0);
    });
    for (const who of [editor, reviewer]) {
      const state = await as(db, who, () =>
        sqlState(() => db.query("insert into flowpilot.sources (workspace_id, name, secret_ciphertext) values ($1,'X',$2)", [WS, CIPHER])),
      );
      expect(state).toBe(DENIED);
    }
  });

  it("nadie lee el secreto cifrado desde el cliente, ni el propietario", async () => {
    expect(await as(db, owner, () => sqlState(() => db.query("select secret_ciphertext from flowpilot.sources")))).toBe(DENIED);
    await as(db, owner, async () => {
      expect((await db.query("select id, name, active from flowpilot.sources where id = $1", [SOURCE])).rowCount).toBe(1);
    });
  });

  it("un ajeno no ve las fuentes de otro espacio", async () => {
    await as(db, other, async () => {
      expect((await db.query("select id from flowpilot.sources where workspace_id = $1", [WS])).rowCount).toBe(0);
    });
  });

  it("rotar y desactivar quedan auditados; created_by no se falsifica", async () => {
    await as(db, owner, async () => {
      await db.query("update flowpilot.sources set secret_ciphertext = $2, active = false where id = $1", [SOURCE, "v1:" + "B".repeat(60)]);
      const { rows } = await db.query<{ action: string }>(
        "select action from flowpilot.audit_log where target_id = $1 order by id", [SOURCE],
      );
      expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(["source.rotated", "source.disabled"]));
      await db.query("insert into flowpilot.sources (workspace_id, name, secret_ciphertext) values ($1,'Y',$2)", [WS, CIPHER]);
      const own = await db.query("select created_by from flowpilot.sources where name = 'Y'");
      expect(own.rows[0]).toEqual({ created_by: OWNER });
    });
  });
});

describe("último uso de la fuente", () => {
  it("el servidor lo registra al ingerir un documento", async () => {
    await asServer(async () => {
      await db.query("select flowpilot.ingest_document($1,$2,$3,null,'nueva.pdf',10,$4)", [randomUUID(), WS, SOURCE, sha("uso")]);
      const { rows } = await db.query<{ last_used_at: Date | null }>("select last_used_at from flowpilot.sources where id = $1", [SOURCE]);
      expect(rows[0]?.last_used_at).not.toBeNull();
    });
  });

  it("un cliente no puede cambiarlo, ni siquiera el propietario", async () => {
    const state = await as(db, owner, () =>
      sqlState(() => db.query("update flowpilot.sources set last_used_at = now() where id = $1", [SOURCE])),
    );
    expect(state).toBe(DENIED);
  });
});

describe("documentos y ejecuciones", () => {
  it("los miembros ven documentos, ejecución y job queda en cola", async () => {
    await as(db, reviewer, async () => {
      const docs = await db.query("select storage_path, status from flowpilot.documents");
      expect(docs.rowCount).toBe(1);
      expect(docs.rows[0]?.status).toBe("recibido");
      expect(String(docs.rows[0]?.storage_path)).toMatch(new RegExp(`^${WS}/[0-9a-f-]{36}\\.pdf$`));
      expect((await db.query("select status from flowpilot.executions")).rows).toEqual([{ status: "en_cola" }]);
    });
    await as(db, owner, async () => {
      expect((await db.query("select status from flowpilot.jobs")).rows).toEqual([{ status: "pending" }]);
    });
  });

  it("un ajeno no ve nada del otro espacio", async () => {
    await as(db, other, async () => {
      for (const t of ["documents", "executions", "execution_steps", "jobs"]) {
        expect((await db.query(`select 1 from flowpilot.${t} where workspace_id = $1`, [WS])).rowCount, t).toBe(0);
      }
    });
  });

  it("los clientes no escriben documentos ni llaman a las funciones del servidor", async () => {
    expect(
      await as(db, owner, () =>
        sqlState(() => db.query("insert into flowpilot.documents (workspace_id, original_name, size_bytes, sha256) values ($1,'x',1,$2)", [WS, sha("x")])),
      ),
    ).toBe(DENIED);
    expect(
      await as(db, owner, () => sqlState(() => db.query("select flowpilot.ingest_document($1,$2,null,$3,'x.pdf',1,$4)", [randomUUID(), WS, OWNER, sha("y")]))),
    ).toBe(DENIED);
    expect(await as(db, owner, () => sqlState(() => db.query("select flowpilot.webhook_gate($1,$2,60)", [SOURCE, sha("z")])))).toBe(DENIED);
    expect(await as(db, owner, () => sqlState(() => db.query("select * from flowpilot.rate_limits")))).toBe(DENIED);
  });

  it("subida manual: editor sí, revisor y ajeno no", async () => {
    await asServer(async () => {
      await db.query("select flowpilot.ingest_document($1,$2,null,$3,'manual.pdf',10,$4)", [randomUUID(), WS, EDITOR, sha("m")]);
      await db.query("savepoint s");
      expect(await sqlState(() => db.query("select flowpilot.ingest_document($1,$2,null,$3,'r.pdf',10,$4)", [randomUUID(), WS, REVIEWER, sha("r")]))).toBe(DENIED);
      await db.query("rollback to savepoint s");
      expect(await sqlState(() => db.query("select flowpilot.ingest_document($1,$2,null,$3,'o.pdf',10,$4)", [randomUUID(), WS, OTHER, sha("o")]))).toBe(DENIED);
    });
  });

  it("una fuente de otro espacio no puede meter documentos aquí", async () => {
    await asServer(async () => {
      expect(await sqlState(() => db.query("select flowpilot.ingest_document($1,$2,$3,null,'x.pdf',10,$4)", [randomUUID(), WS2, SOURCE, sha("w")]))).toBe(DENIED);
    });
  });

  it("la auditoría registra la recepción sin el nombre del fichero", async () => {
    const { rows } = await db.query("select details from flowpilot.audit_log where action = 'document.received'");
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain("factura.pdf");
  });
});

describe("webhook_gate", () => {
  it("ok, luego firma repetida → replay", async () => {
    await asServer(async () => {
      const h = sha("firma-1");
      expect((await db.query("select flowpilot.webhook_gate($1,$2,60) r", [SOURCE, h])).rows[0]?.r).toBe("ok");
      expect((await db.query("select flowpilot.webhook_gate($1,$2,60) r", [SOURCE, h])).rows[0]?.r).toBe("replay");
    });
  });

  it("supera el límite por minuto → rate_limited", async () => {
    await asServer(async () => {
      const results: string[] = [];
      for (let i = 0; i < 4; i++) {
        const { rows } = await db.query<{ r: string }>("select flowpilot.webhook_gate($1,$2,3) r", [SOURCE, sha(`lim-${i}`)]);
        results.push(rows[0]?.r ?? "");
      }
      expect(results).toEqual(["ok", "ok", "ok", "rate_limited"]);
    });
  });

  it("fuente desactivada o inexistente → inactive", async () => {
    await asServer(async () => {
      await db.query("update flowpilot.sources set active = false where id = $1", [SOURCE]);
      expect((await db.query("select flowpilot.webhook_gate($1,$2,60) r", [SOURCE, sha("i")])).rows[0]?.r).toBe("inactive");
      expect((await db.query("select flowpilot.webhook_gate($1,$2,60) r", [randomUUID(), sha("j")])).rows[0]?.r).toBe("inactive");
    });
  });
});
