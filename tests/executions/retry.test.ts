// © 2026 VIDAL ECOSYSTEM
// «Reintentar» (spec 005, REQ-B5-09). Base simulada con una interfaz propia.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { retryExecution, type RetryStore } from "@/lib/server/executions";

const EXEC = "a0000000-0000-4000-8000-000000000001";
const ACTOR = "a0000000-0000-4000-8000-000000000002";
const NEW = "a0000000-0000-4000-8000-000000000003";

function store(result: string | "forbidden"): RetryStore & { calls: { actorId: string; executionId: string }[] } {
  const calls: { actorId: string; executionId: string }[] = [];
  return {
    calls,
    retry: async (args) => {
      calls.push(args);
      return result;
    },
  };
}

describe("retryExecution", () => {
  it("devuelve la ejecución nueva y pasa el usuario autenticado", async () => {
    const s = store(NEW);
    expect(await retryExecution({ actorId: ACTOR, executionId: EXEC }, s)).toEqual({ status: "queued", executionId: NEW });
    expect(s.calls).toEqual([{ actorId: ACTOR, executionId: EXEC }]);
  });

  it("no reintenta lo que no está en fallido", async () => {
    expect(await retryExecution({ actorId: ACTOR, executionId: EXEC }, store("conflict"))).toEqual({ status: "conflict" });
  });

  it("no encuentra la ejecución", async () => {
    expect(await retryExecution({ actorId: ACTOR, executionId: EXEC }, store("not_found"))).toEqual({ status: "not_found" });
  });

  it("solo el propietario reintenta", async () => {
    expect(await retryExecution({ actorId: ACTOR, executionId: EXEC }, store("forbidden"))).toEqual({ status: "forbidden" });
  });

  it("rechaza una respuesta inesperada de la base", async () => {
    await expect(retryExecution({ actorId: ACTOR, executionId: EXEC }, store("otra cosa"))).rejects.toThrow();
  });
});
