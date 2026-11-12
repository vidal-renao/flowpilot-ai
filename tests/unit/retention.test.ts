// © 2026 VIDAL ECOSYSTEM
// Purga por retención (ADR-0005, bloque B9): servicio y ruta. La base y Storage son dobles.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  FLOWPILOT_SERVICE_TOKEN: "n".repeat(40),
  FLOWPILOT_WORKER_TOKEN: "w".repeat(40),
  FLOWPILOT_MAINTENANCE_TOKEN: "m".repeat(40),
}));
const rpc = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getServerEnv: () => env }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc, storage: { from: () => ({ remove }) } }),
  DOCUMENTS_BUCKET: "flowpilot-documents",
}));

import { POST as purgeRoute } from "@/app/api/maintenance/purge/route";
import { runPurge, type RetentionStore } from "@/lib/server/retention";

const WS = "a0000000-0000-4000-8000-000000000001";
const DOC = (n: number) => `a0000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const item = (n: number) => ({ workspaceId: WS, documentId: DOC(n), path: `${WS}/${DOC(n)}.pdf` });

function store(overrides: Partial<RetentionStore> = {}): RetentionStore {
  return {
    purge: async () => ({ dryRun: false, documentsCleared: 1, executionsDeleted: 0, storage: [item(1)] }),
    removeObjects: async () => true,
    markStoragePurged: async (ids) => ids.length,
    ...overrides,
  };
}

beforeEach(() => {
  rpc.mockReset();
  remove.mockReset();
});

describe("runPurge", () => {
  it("borra los objetos y confirma solo los borrados", async () => {
    const removed: string[][] = [];
    const marked: string[][] = [];
    const result = await runPurge(
      {},
      store({
        purge: async () => ({ dryRun: false, documentsCleared: 2, executionsDeleted: 3, storage: [item(1), item(2)] }),
        removeObjects: async (paths) => {
          removed.push(paths);
          return true;
        },
        markStoragePurged: async (ids) => {
          marked.push(ids);
          return ids.length;
        },
      }),
    );

    expect(result).toEqual({
      status: "ok",
      report: { dryRun: false, documentsCleared: 2, executionsDeleted: 3, storageDeleted: 2, storagePending: 0 },
    });
    expect(removed).toEqual([[item(1).path, item(2).path]]);
    expect(marked).toEqual([[DOC(1), DOC(2)]]);
  });

  it("en seco no toca Storage ni confirma nada", async () => {
    const markStoragePurged = vi.fn();
    const removeObjects = vi.fn();
    const result = await runPurge(
      { dryRun: true },
      store({
        purge: async () => ({ dryRun: true, documentsCleared: 5, executionsDeleted: 1, storage: [item(1)] }),
        removeObjects,
        markStoragePurged,
      }),
    );

    expect(result).toEqual({
      status: "ok",
      report: { dryRun: true, documentsCleared: 5, executionsDeleted: 1, storageDeleted: 0, storagePending: 1 },
    });
    expect(removeObjects).not.toHaveBeenCalled();
    expect(markStoragePurged).not.toHaveBeenCalled();
  });

  it("si Storage falla no marca nada: el documento sigue siendo candidato", async () => {
    const markStoragePurged = vi.fn();
    const result = await runPurge({}, store({ removeObjects: async () => false, markStoragePurged }));

    expect(result).toMatchObject({ status: "ok", report: { storageDeleted: 0, storagePending: 1 } });
    expect(markStoragePurged).not.toHaveBeenCalled();
  });

  it("propaga un fallo de la base como internal", async () => {
    await expect(runPurge({}, store({ purge: async () => null }))).resolves.toEqual({ status: "internal" });
    await expect(runPurge({}, store({ markStoragePurged: async () => null }))).resolves.toEqual({ status: "internal" });
  });

  it("pasa el espacio y el límite tal como se piden, con 500 por defecto", async () => {
    const calls: unknown[] = [];
    const spy = store({
      purge: async (input) => {
        calls.push(input);
        return { dryRun: false, documentsCleared: 0, executionsDeleted: 0, storage: [] };
      },
    });
    await runPurge({}, spy);
    await runPurge({ workspaceId: WS, limit: 10, dryRun: true }, spy);

    expect(calls).toEqual([
      { workspaceId: null, limit: 500, dryRun: false },
      { workspaceId: WS, limit: 10, dryRun: true },
    ]);
  });
});

describe("POST /api/maintenance/purge", () => {
  const post = (body: unknown, auth: string | null): NextRequest =>
    new NextRequest("http://localhost:3100/api/maintenance/purge", {
      method: "POST",
      body: JSON.stringify(body),
      headers: auth ? { authorization: auth, "content-type": "application/json" } : { "content-type": "application/json" },
    });

  it("sin token responde 401 y no llama a la base", async () => {
    expect((await purgeRoute(post({}, null))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("con el token de n8n o del worker responde 401: la purga tiene su propio token", async () => {
    expect((await purgeRoute(post({}, `Bearer ${env.FLOWPILOT_SERVICE_TOKEN}`))).status).toBe(401);
    expect((await purgeRoute(post({}, `Bearer ${env.FLOWPILOT_WORKER_TOKEN}`))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza un cuerpo que no cumple el esquema", async () => {
    const res = await purgeRoute(post({ workspaceId: "no-es-uuid" }, `Bearer ${env.FLOWPILOT_MAINTENANCE_TOKEN}`));
    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("con el token de mantenimiento ejecuta la purga y devuelve los contadores", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "purge_expired"
        ? { data: { dryRun: false, documentsCleared: 1, executionsDeleted: 2, storage: [item(1)] }, error: null }
        : { data: 1, error: null },
    );
    remove.mockResolvedValue({ data: [], error: null });

    const res = await purgeRoute(post({}, `Bearer ${env.FLOWPILOT_MAINTENANCE_TOKEN}`));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      dryRun: false,
      documentsCleared: 1,
      executionsDeleted: 2,
      storageDeleted: 1,
      storagePending: 0,
    });
  });

  it("un resultado de la base fuera de esquema es 500, no una purga a medias", async () => {
    rpc.mockResolvedValue({ data: { documentsCleared: "muchos" }, error: null });
    expect((await purgeRoute(post({}, `Bearer ${env.FLOWPILOT_MAINTENANCE_TOKEN}`))).status).toBe(500);
    expect(remove).not.toHaveBeenCalled();
  });
});
