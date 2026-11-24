// © 2026 VIDAL ECOSYSTEM
// Worker de la cola (REQ-B2-02, 03, 05 y 18). Red sustituida por un doble.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseWorkerConfig, runCycle, runLoop, type WorkerConfig } from "@/worker/loop.ts";

const EXECUTION = "60000000-0000-4000-8000-000000000001";
const raw = {
  API_BASE_URL: "http://api.test",
  FLOWPILOT_WORKER_TOKEN: "w".repeat(40),
  N8N_TRIGGER_URL: "http://n8n.test/webhook/flowpilot-documents",
  N8N_TRIGGER_TOKEN: "t".repeat(40),
};
const config: WorkerConfig = parseWorkerConfig({ ...raw, WORKER_ID: "worker-1" });

type Call = { url: string; init: RequestInit };
function network(responses: { claim?: () => Response; trigger?: () => Response; release?: () => Response }) {
  const calls: Call[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const reply = url.endsWith("/claim") ? responses.claim : url.includes("/release") ? responses.release : responses.trigger;
    if (!reply) throw new Error(`llamada inesperada: ${url}`);
    return reply();
  });
  return { calls, fetcher };
}
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const oneJob = json({ jobs: [{ jobId: 7, executionId: EXECUTION, attempt: 2 }] });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("parseWorkerConfig", () => {
  it("aplica valores por defecto", () => {
    const parsed = parseWorkerConfig(raw);
    expect(parsed.WORKER_POLL_INTERVAL_S).toBe(10);
    expect(parsed.WORKER_BATCH_SIZE).toBe(5);
  });

  it("falla sin mostrar valores", () => {
    expect(() => parseWorkerConfig({ ...raw, FLOWPILOT_WORKER_TOKEN: "corto-secreto" })).toThrow(/FLOWPILOT_WORKER_TOKEN/);
    try {
      parseWorkerConfig({ ...raw, FLOWPILOT_WORKER_TOKEN: "corto-secreto" });
    } catch (error) {
      expect(error instanceof Error ? error.message : "").not.toContain("corto-secreto");
    }
  });
});

describe("runCycle", () => {
  it("reclama con su token y envía a n8n solo ejecución e intento", async () => {
    const { calls, fetcher } = network({ claim: oneJob, trigger: json({ ok: true }) });
    expect(await runCycle(config, fetcher)).toEqual({ apiOk: true, claimed: 1 });
    const [claim, trigger] = calls;
    expect(claim?.url).toBe("http://api.test/api/jobs/claim");
    expect(new Headers(claim?.init.headers).get("authorization")).toBe(`Bearer ${raw.FLOWPILOT_WORKER_TOKEN}`);
    expect(JSON.parse(String(claim?.init.body))).toEqual({ workerId: "worker-1", limit: 5 });
    expect(trigger?.url).toBe(raw.N8N_TRIGGER_URL);
    expect(new Headers(trigger?.init.headers).get("x-flowpilot-trigger")).toBe(raw.N8N_TRIGGER_TOKEN);
    expect(new Headers(trigger?.init.headers).get("authorization")).toBeNull();
    expect(JSON.parse(String(trigger?.init.body))).toEqual({ executionId: EXECUTION, attempt: 2 });
  });

  it("sin trabajos no llama a n8n", async () => {
    const { calls, fetcher } = network({ claim: json({ jobs: [] }) });
    expect(await runCycle(config, fetcher)).toEqual({ apiOk: true, claimed: 0 });
    expect(calls).toHaveLength(1);
  });

  it.each([
    ["5xx", () => new Response("", { status: 502 })],
    ["404: workflow sin publicar", () => new Response("", { status: 404 })],
    ["403: token mal configurado", () => new Response("", { status: 403 })],
  ])("n8n con %s libera el trabajo sin consumir intento", async (_name, trigger) => {
    const { calls, fetcher } = network({ claim: oneJob, trigger, release: json({ released: true }) });
    await runCycle(config, fetcher);
    const release = calls.at(-1);
    expect(release?.url).toBe("http://api.test/api/jobs/7/release");
    expect(JSON.parse(String(release?.init.body))).toEqual({ attempt: 2 });
  });

  it("n8n apagado también libera el trabajo", async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      calls.push(url);
      if (url === raw.N8N_TRIGGER_URL) throw new TypeError("fetch failed");
      return url.endsWith("/claim") ? oneJob() : json({ released: true })();
    });
    expect((await runCycle(config, fetcher)).apiOk).toBe(true);
    expect(calls.at(-1)).toBe("http://api.test/api/jobs/7/release");
  });

  it("si falla la liberación, sigue y deja log con ids", async () => {
    const { fetcher } = network({ claim: oneJob, trigger: () => new Response("", { status: 500 }), release: json({}, 500) });
    expect((await runCycle(config, fetcher)).apiOk).toBe(true);
    expect(console.error).toHaveBeenCalledWith("[worker] liberación fallida", { jobId: 7, executionId: EXECUTION, attempt: 2, status: 500 });
  });

  it("si la API falla, informa sin lanzar", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await runCycle(config, down)).toEqual({ apiOk: false, claimed: 0 });
    const { fetcher } = network({ claim: json({ error: "internal" }, 500) });
    expect(await runCycle(config, fetcher)).toEqual({ apiOk: false, claimed: 0 });
  });

  it("una respuesta de reclamo inesperada cuenta como fallo de la API", async () => {
    const { fetcher } = network({ claim: json({ jobs: [{ jobId: "x" }] }) });
    expect(await runCycle(config, fetcher)).toEqual({ apiOk: false, claimed: 0 });
  });

  it("los logs solo llevan ids, intento y estado", async () => {
    const { fetcher } = network({ claim: oneJob, trigger: () => new Response("cuerpo con datos", { status: 500 }), release: json({ released: true }) });
    await runCycle(config, fetcher);
    for (const call of vi.mocked(console.error).mock.calls) {
      const fields = Object.keys((call[1] as object) ?? {});
      expect(fields.every((key) => ["jobId", "executionId", "attempt", "status"].includes(key))).toBe(true);
    }
  });
});

describe("runLoop", () => {
  it("espera más tras fallos de la API y, al recuperarse vacía, inicia el backoff de inactividad", async () => {
    const results = [false, false, false, false, false, true];
    const waits: number[] = [];
    const stop = new AbortController();
    await runLoop({
      config,
      signal: stop.signal,
      cycle: async () => ({ apiOk: results.shift() ?? true, claimed: 0 }),
      wait: async (ms) => {
        waits.push(ms);
        if (results.length === 0) stop.abort();
      },
    });
    expect(waits).toEqual([20000, 40000, 60000, 60000, 60000, 20000]);
  });

  it("aumenta la espera con la cola vacía hasta 60 s", async () => {
    const claimed = [0, 0, 0, 0];
    const waits: number[] = [];
    const stop = new AbortController();
    await runLoop({
      config,
      signal: stop.signal,
      cycle: async () => ({ apiOk: true, claimed: claimed.shift() ?? 0 }),
      wait: async (ms) => {
        waits.push(ms);
        if (claimed.length === 0) stop.abort();
      },
    });
    expect(waits).toEqual([20000, 40000, 60000, 60000]);
  });

  it("reinicia la espera de inactividad cuando reclama trabajo", async () => {
    const claimed = [0, 0, 1, 0];
    const waits: number[] = [];
    const stop = new AbortController();
    await runLoop({
      config,
      signal: stop.signal,
      cycle: async () => ({ apiOk: true, claimed: claimed.shift() ?? 0 }),
      wait: async (ms) => {
        waits.push(ms);
        if (claimed.length === 0) stop.abort();
      },
    });
    expect(waits).toEqual([20000, 40000, 10000, 20000]);
  });

  it("al recibir la señal termina el ciclo en curso y no empieza otro", async () => {
    const stop = new AbortController();
    let cycles = 0;
    await runLoop({
      config,
      signal: stop.signal,
      cycle: async () => {
        cycles += 1;
        stop.abort();
        return { apiOk: true, claimed: 1 };
      },
      wait: async () => undefined,
    });
    expect(cycles).toBe(1);
  });
});
