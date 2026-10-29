// © 2026 VIDAL ECOSYSTEM
// Utilidades para tests de RLS contra un Postgres desechable (nunca Supabase).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

const root = join(__dirname, "..", "..");

export function testDatabaseUrl(): string {
  const url = process.env.RLS_TEST_DATABASE_URL;
  if (!url) throw new Error("Define RLS_TEST_DATABASE_URL (Postgres desechable; ver tests/README.md)");
  if (url.includes("supabase.co") || url.includes("pooler.supabase.com")) {
    throw new Error("Los tests de RLS nunca se ejecutan contra Supabase");
  }
  return url;
}

/** Recrea flowpilot desde cero: stub de Supabase + todas las migraciones en orden. */
export async function resetDatabase(admin: Client): Promise<void> {
  await admin.query("drop schema if exists flowpilot cascade");
  await admin.query("drop schema if exists auth cascade");
  await admin.query(readFileSync(join(root, "tests/rls/fixtures/supabase-stub.sql"), "utf8"));
  const dir = join(root, "supabase/migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await admin.query(readFileSync(join(dir, file), "utf8"));
  }
}

export type Session = { role: "anon" } | { role: "authenticated"; userId: string };

/** Ejecuta `fn` como ese usuario dentro de una transacción que siempre se deshace. */
export async function as<T>(db: Client, session: Session, fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query(`set local role ${session.role}`);
    const claims = session.role === "authenticated" ? JSON.stringify({ sub: session.userId, role: "authenticated" }) : "";
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    return await fn();
  } finally {
    await db.query("rollback");
  }
}

/** Código SQLSTATE del error lanzado por `fn`, o null si no falla. */
export async function sqlState(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
      return error.code;
    }
    throw error;
  }
}
