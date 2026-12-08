// © 2026 VIDAL ECOSYSTEM
// El registro de actividad nunca muestra códigos internos: toda acción que escribe la base de datos
// está declarada y tiene texto en los tres idiomas.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

const dir = join(process.cwd(), "supabase/migrations");

/** Literales `'grupo.accion'` de cada llamada que escribe en `audit_log` (puede ocupar varias líneas). */
const WRITTEN = [
  ...new Set(
    readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .flatMap((f) => readFileSync(join(dir, f), "utf8").split(";"))
      .filter((statement) => /flowpilot\.(write_audit|audit_as)\(|insert into flowpilot\.audit_log/.test(statement))
      .flatMap((statement) => [...statement.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1] ?? "")),
  ),
].sort();

function text(messages: typeof de, action: string): unknown {
  return action
    .split(".")
    .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], messages.espacio.registro.acciones);
}

describe("registro de actividad", () => {
  it("declara todas las acciones que escriben las migraciones", () => {
    expect(WRITTEN.length).toBeGreaterThan(20);
    expect(WRITTEN.filter((action) => !(AUDIT_ACTIONS as readonly string[]).includes(action))).toEqual([]);
  });

  it.each([
    ["de", de],
    ["en", en],
    ["es", es],
  ])("%s: cada acción tiene texto", (_locale, messages) => {
    expect(WRITTEN.filter((action) => typeof text(messages, action) !== "string")).toEqual([]);
  });
});
