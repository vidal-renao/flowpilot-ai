// © 2026 VIDAL ECOSYSTEM
// Spec 001 · criterio: un usuario de un espacio no puede leer ni escribir nada de otro.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const ALICE = "00000000-0000-4000-8000-00000000000a"; // propietaria de W1
const BRUNO = "00000000-0000-4000-8000-00000000000b"; // ajeno a W1
const CARLA = "00000000-0000-4000-8000-00000000000c"; // revisora de W1
const W1 = "10000000-0000-4000-8000-000000000001";

const RLS_DENIED = "42501"; // insufficient_privilege / violación de política
const CHECK_FAILED = "23514";

const db = new Client({ connectionString: testDatabaseUrl() });

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query("insert into auth.users (id, email) values ($1,'alice@test.local'),($2,'bruno@test.local'),($3,'carla@test.local')", [ALICE, BRUNO, CARLA]);
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1, 'Treuhand Muster AG', $2)", [W1, ALICE]);
  await db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner'),($1,$3,'reviewer')", [W1, ALICE, CARLA]);
});

afterAll(async () => {
  await db.end();
});

const alice = { role: "authenticated", userId: ALICE } as const;
const bruno = { role: "authenticated", userId: BRUNO } as const;
const carla = { role: "authenticated", userId: CARLA } as const;

describe("RLS forzada", () => {
  it("está activada y forzada en todas las tablas de flowpilot", async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'flowpilot' and c.relkind = 'r'`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row, row.relname).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true });
    }
  });
});

describe("anon", () => {
  it("no puede leer espacios ni miembros", async () => {
    expect(await as(db, { role: "anon" }, () => sqlState(() => db.query("select * from flowpilot.workspaces")))).toBe(RLS_DENIED);
    expect(await as(db, { role: "anon" }, () => sqlState(() => db.query("select * from flowpilot.memberships")))).toBe(RLS_DENIED);
  });

  it("no puede crear espacios", async () => {
    const state = await as(db, { role: "anon" }, () => sqlState(() => db.query("select flowpilot.create_workspace('X')")));
    expect(state).toBe(RLS_DENIED);
  });
});

describe("aislamiento entre espacios", () => {
  it("un ajeno no ve el espacio ni sus miembros", async () => {
    await as(db, bruno, async () => {
      expect((await db.query("select id from flowpilot.workspaces")).rowCount).toBe(0);
      expect((await db.query("select * from flowpilot.memberships")).rowCount).toBe(0);
    });
  });

  it("un ajeno no puede modificar el espacio", async () => {
    await as(db, bruno, async () => {
      const res = await db.query("update flowpilot.workspaces set name = 'pirata' where id = $1", [W1]);
      expect(res.rowCount).toBe(0);
    });
  });

  it("un ajeno no puede añadirse como miembro", async () => {
    const state = await as(db, bruno, () =>
      sqlState(() => db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'owner')", [W1, BRUNO])),
    );
    expect(state).toBe(RLS_DENIED);
  });

  it("un ajeno no puede borrar miembros", async () => {
    await as(db, bruno, async () => {
      const res = await db.query("delete from flowpilot.memberships where workspace_id = $1", [W1]);
      expect(res.rowCount).toBe(0);
    });
  });

  it("los espacios de un usuario no aparecen a otro", async () => {
    await as(db, bruno, async () => {
      await db.query("select flowpilot.create_workspace('Bruno GmbH', 'en')");
      expect((await db.query("select name from flowpilot.workspaces")).rows).toEqual([{ name: "Bruno GmbH" }]);
    });
    await as(db, alice, async () => {
      expect((await db.query("select name from flowpilot.workspaces")).rows).toEqual([{ name: "Treuhand Muster AG" }]);
    });
  });
});

describe("roles dentro de un espacio", () => {
  it("create_workspace deja al creador como propietario", async () => {
    await as(db, bruno, async () => {
      const { rows } = await db.query<{ id: string }>("select flowpilot.create_workspace('  Neu AG  ') as id");
      const id = rows[0]?.id;
      const ws = await db.query("select name, created_by, locale, retention_days from flowpilot.workspaces where id = $1", [id]);
      expect(ws.rows[0]).toEqual({ name: "Neu AG", created_by: BRUNO, locale: "de", retention_days: 90 });
      const m = await db.query("select user_id, role from flowpilot.memberships where workspace_id = $1", [id]);
      expect(m.rows).toEqual([{ user_id: BRUNO, role: "owner" }]);
    });
  });

  it("nadie inserta espacios directamente, solo vía create_workspace", async () => {
    const state = await as(db, alice, () =>
      sqlState(() => db.query("insert into flowpilot.workspaces (name, created_by) values ('X', $1)", [ALICE])),
    );
    expect(state).toBe(RLS_DENIED);
  });

  it("la revisora ve el espacio y sus miembros, pero no puede editarlo", async () => {
    await as(db, carla, async () => {
      expect((await db.query("select id from flowpilot.workspaces")).rowCount).toBe(1);
      expect((await db.query("select user_id from flowpilot.memberships")).rowCount).toBe(2);
      expect((await db.query("update flowpilot.workspaces set name = 'x' where id = $1", [W1])).rowCount).toBe(0);
    });
  });

  it("la revisora no puede añadir miembros ni ascenderse", async () => {
    const insert = await as(db, carla, () =>
      sqlState(() => db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'editor')", [W1, BRUNO])),
    );
    expect(insert).toBe(RLS_DENIED);
    await as(db, carla, async () => {
      const res = await db.query("update flowpilot.memberships set role = 'owner' where workspace_id = $1 and user_id = $2", [W1, CARLA]);
      expect(res.rowCount).toBe(0);
    });
  });

  it("la propietaria añade miembros y edita el espacio", async () => {
    await as(db, alice, async () => {
      await db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1,$2,'editor')", [W1, BRUNO]);
      const res = await db.query("update flowpilot.workspaces set name = 'Treuhand Muster AG (Basel)' where id = $1", [W1]);
      expect(res.rowCount).toBe(1);
    });
  });

  it("un miembro puede salir del espacio", async () => {
    await as(db, carla, async () => {
      const res = await db.query("delete from flowpilot.memberships where workspace_id = $1 and user_id = $2", [W1, CARLA]);
      expect(res.rowCount).toBe(1);
    });
  });
});

describe("integridad", () => {
  it("el último propietario no puede salir ni degradarse", async () => {
    expect(
      await as(db, alice, () => sqlState(() => db.query("delete from flowpilot.memberships where workspace_id = $1 and user_id = $2", [W1, ALICE]))),
    ).toBe(CHECK_FAILED);
    expect(
      await as(db, alice, () =>
        sqlState(() => db.query("update flowpilot.memberships set role = 'editor' where workspace_id = $1 and user_id = $2", [W1, ALICE])),
      ),
    ).toBe(CHECK_FAILED);
  });

  it("created_by no se puede cambiar", async () => {
    await as(db, alice, async () => {
      await db.query("update flowpilot.workspaces set created_by = $2 where id = $1", [W1, BRUNO]);
      const { rows } = await db.query("select created_by from flowpilot.workspaces where id = $1", [W1]);
      expect(rows[0]).toEqual({ created_by: ALICE });
    });
  });

  it("el consentimiento de IA lo sella el servidor (fecha y autor)", async () => {
    await as(db, alice, async () => {
      await db.query(
        "update flowpilot.workspaces set ai_external_consent_at = '2000-01-01', ai_external_consent_by = $2 where id = $1",
        [W1, BRUNO],
      );
      const { rows } = await db.query<{ by: string; recent: boolean }>(
        "select ai_external_consent_by as by, ai_external_consent_at > now() - interval '1 minute' as recent from flowpilot.workspaces where id = $1",
        [W1],
      );
      expect(rows[0]).toEqual({ by: ALICE, recent: true });
    });
  });

  it("la retención solo admite 30–365 días", async () => {
    const state = await as(db, alice, () =>
      sqlState(() => db.query("update flowpilot.workspaces set retention_days = 5 where id = $1", [W1])),
    );
    expect(state).toBe(CHECK_FAILED);
  });
});
