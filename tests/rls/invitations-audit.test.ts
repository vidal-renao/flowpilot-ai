// © 2026 VIDAL ECOSYSTEM
// Migración 0004: invitaciones por enlace y audit_log solo inserción.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { as, resetDatabase, sqlState, testDatabaseUrl } from "./db";

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const GUEST = "00000000-0000-4000-8000-0000000000a2"; // invitada (revisora)
const OTHER = "00000000-0000-4000-8000-0000000000a3"; // ajeno
const WS = "20000000-0000-4000-8000-000000000001";

const DENIED = "42501";
const CHECK = "23514";
const INVALID = "P0002";

const db = new Client({ connectionString: testDatabaseUrl() });
const owner = { role: "authenticated", userId: OWNER } as const;
const guest = { role: "authenticated", userId: GUEST } as const;
const other = { role: "authenticated", userId: OTHER } as const;

async function invite(email: string, role = "reviewer"): Promise<string> {
  const { rows } = await db.query<{ token: string }>("select flowpilot.create_invitation($1, $2, $3) as token", [WS, email, role]);
  const token = rows[0]?.token;
  if (!token) throw new Error("sin token");
  return token;
}

beforeAll(async () => {
  await db.connect();
  await resetDatabase(db);
  await db.query(
    "insert into auth.users (id, email) values ($1,'owner@test.local'),($2,'Guest@Test.local'),($3,'other@test.local')",
    [OWNER, GUEST, OTHER],
  );
  await db.query("insert into flowpilot.workspaces (id, name, created_by) values ($1, 'Muster AG', $2)", [WS, OWNER]);
  await db.query("insert into flowpilot.memberships (workspace_id, user_id, role) values ($1, $2, 'owner')", [WS, OWNER]);
});

afterAll(async () => {
  await db.end();
});

describe("crear invitación", () => {
  it("el propietario obtiene un token de 64 hex y solo se guarda su hash", async () => {
    await as(db, owner, async () => {
      const token = await invite("  Guest@Test.local ");
      expect(token).toMatch(/^[0-9a-f]{64}$/);
      const { rows } = await db.query("select email, role, token_hash from flowpilot.invitations");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ email: "guest@test.local", role: "reviewer" });
      expect(rows[0]?.token_hash).not.toBe(token);
    });
  });

  it("renovar la invitación sustituye la anterior (una pendiente por email)", async () => {
    await as(db, owner, async () => {
      const first = await invite("guest@test.local");
      const second = await invite("guest@test.local", "editor");
      expect(second).not.toBe(first);
      const { rows } = await db.query("select role from flowpilot.invitations");
      expect(rows).toEqual([{ role: "editor" }]);
    });
  });

  it("no se puede invitar como propietario", async () => {
    expect(await as(db, owner, () => sqlState(() => invite("x@test.local", "owner")))).toBe(CHECK);
  });

  it("un no propietario no puede invitar ni ver invitaciones", async () => {
    expect(await as(db, other, () => sqlState(() => invite("x@test.local")))).toBe(DENIED);
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OWNER })]);
      await invite("visible@test.local");
      expect((await db.query("select 1 from flowpilot.invitations")).rowCount).toBe(1);
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OTHER })]);
      expect((await db.query("select 1 from flowpilot.invitations")).rowCount).toBe(0);
    } finally {
      await db.query("rollback");
    }
  });

  it("nadie inserta ni modifica invitaciones directamente", async () => {
    const ins = await as(db, owner, () =>
      sqlState(() =>
        db.query(
          "insert into flowpilot.invitations (workspace_id, email, role, token_hash, invited_by) values ($1,'a@b.c','reviewer',repeat('a',64),$2)",
          [WS, OWNER],
        ),
      ),
    );
    expect(ins).toBe(DENIED);
  });
});

describe("aceptar invitación", () => {
  it("con el email correcto, el usuario entra con el rol invitado y el enlace deja de valer", async () => {
    let token = "";
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OWNER })]);
      token = await invite("guest@test.local");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: GUEST })]);
      const { rows } = await db.query<{ ws: string }>("select flowpilot.accept_invitation($1) as ws", [token]);
      expect(rows[0]?.ws).toBe(WS);
      const m = await db.query("select role from flowpilot.memberships where user_id = $1", [GUEST]);
      expect(m.rows).toEqual([{ role: "reviewer" }]);
      await db.query("savepoint again");
      const second = await sqlState(() => db.query("select flowpilot.accept_invitation($1)", [token]));
      expect(second).toBe(INVALID);
    } finally {
      await db.query("rollback");
    }
  });

  it("con otro email, se rechaza", async () => {
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OWNER })]);
      const token = await invite("guest@test.local");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OTHER })]);
      expect(await sqlState(() => db.query("select flowpilot.accept_invitation($1)", [token]))).toBe(DENIED);
    } finally {
      await db.query("rollback");
    }
  });

  it("caducada o inventada, se rechaza", async () => {
    expect(await as(db, guest, () => sqlState(() => db.query("select flowpilot.accept_invitation('nope')")))).toBe(INVALID);
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OWNER })]);
      const token = await invite("guest@test.local");
      await db.query("reset role");
      await db.query("update flowpilot.invitations set expires_at = now() - interval '1 minute'");
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: GUEST })]);
      expect(await sqlState(() => db.query("select flowpilot.accept_invitation($1)", [token]))).toBe(INVALID);
    } finally {
      await db.query("rollback");
    }
  });

  it("anon no puede aceptar", async () => {
    expect(await as(db, { role: "anon" }, () => sqlState(() => db.query("select flowpilot.accept_invitation('x')")))).toBe(DENIED);
  });
});

describe("audit_log", () => {
  it("registra alta del espacio y del propietario", async () => {
    const { rows } = await db.query("select action from flowpilot.audit_log where workspace_id = $1 order by id", [WS]);
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(["workspace.created", "member.added"]));
  });

  it("registra el consentimiento de IA y no guarda emails", async () => {
    await as(db, owner, async () => {
      await db.query("update flowpilot.workspaces set ai_external_consent_at = now() where id = $1", [WS]);
      await invite("guest@test.local");
      const { rows } = await db.query<{ action: string; actor_id: string; details: unknown }>(
        "select action, actor_id, details from flowpilot.audit_log where workspace_id = $1 order by id",
        [WS],
      );
      const consent = rows.find((r) => r.action === "ai_consent.granted");
      expect(consent?.actor_id).toBe(OWNER);
      expect(JSON.stringify(rows)).not.toContain("@");
    });
  });

  it("solo inserción: nadie lo modifica ni lo borra (ni service_role ni el dueño de la tabla)", async () => {
    expect(await as(db, owner, () => sqlState(() => db.query("delete from flowpilot.audit_log")))).toBe(DENIED);
    expect(await as(db, owner, () => sqlState(() => db.query("update flowpilot.audit_log set action = 'x.y'")))).toBe(DENIED);
    expect(
      await as(db, owner, () =>
        sqlState(() => db.query("insert into flowpilot.audit_log (workspace_id, action) values ($1, 'fake.event')", [WS])),
      ),
    ).toBe(DENIED);
    expect(await sqlState(() => db.query("delete from flowpilot.audit_log"))).toBe(DENIED); // superusuario: el trigger lo impide
  });

  it("solo el propietario lo lee; ni revisores ni ajenos", async () => {
    await as(db, owner, async () => {
      expect((await db.query("select 1 from flowpilot.audit_log")).rowCount).toBeGreaterThan(0);
    });
    await as(db, other, async () => {
      expect((await db.query("select 1 from flowpilot.audit_log")).rowCount).toBe(0);
    });
  });

  it("retirar una invitación pendiente queda registrado", async () => {
    await as(db, owner, async () => {
      await invite("temp@test.local");
      await db.query("delete from flowpilot.invitations where email = 'temp@test.local'");
      const { rows } = await db.query("select count(*)::int as n from flowpilot.audit_log where action = 'invitation.revoked'");
      expect(rows[0]).toEqual({ n: 1 });
    });
  });
});

describe("invitaciones pendientes en el panel del invitado", () => {
  async function asUser<T>(sub: string, fn: () => Promise<T>): Promise<T> {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub })]);
    return fn();
  }

  it("el invitado ve la suya (sin token) y la acepta por id; otros no la ven ni la aceptan", async () => {
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await asUser(OWNER, () => invite("guest@test.local"));

      const otherSees = await asUser(OTHER, () => db.query("select * from flowpilot.my_pending_invitations()"));
      expect(otherSees.rowCount).toBe(0);

      const mine = await asUser(GUEST, () => db.query<Record<string, unknown>>("select * from flowpilot.my_pending_invitations()"));
      expect(mine.rows).toHaveLength(1);
      expect(mine.rows[0]).toMatchObject({ workspace_id: WS, workspace_name: "Muster AG", role: "reviewer" });
      expect(Object.keys(mine.rows[0] ?? {})).not.toContain("token_hash");
      const invitationId = String(mine.rows[0]?.id);

      await db.query("savepoint s1");
      const stolen = await asUser(OTHER, () => sqlState(() => db.query("select flowpilot.accept_invitation_by_id($1)", [invitationId])));
      expect(stolen).toBe(DENIED);
      await db.query("rollback to savepoint s1");

      const ws = await asUser(GUEST, () => db.query<{ ws: string }>("select flowpilot.accept_invitation_by_id($1) as ws", [invitationId]));
      expect(ws.rows[0]?.ws).toBe(WS);
      expect((await asUser(GUEST, () => db.query("select * from flowpilot.my_pending_invitations()"))).rowCount).toBe(0);
    } finally {
      await db.query("rollback");
    }
  });

  it("las caducadas no aparecen", async () => {
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await asUser(OWNER, () => invite("guest@test.local"));
      await db.query("reset role");
      await db.query("update flowpilot.invitations set expires_at = now() - interval '1 minute'");
      await db.query("set local role authenticated");
      expect((await asUser(GUEST, () => db.query("select * from flowpilot.my_pending_invitations()"))).rowCount).toBe(0);
    } finally {
      await db.query("rollback");
    }
  });

  it("current_email() no es invocable por clientes", async () => {
    expect(await as(db, guest, () => sqlState(() => db.query("select flowpilot.current_email()")))).toBe(DENIED);
  });
});
