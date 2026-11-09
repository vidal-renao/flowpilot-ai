// © 2026 VIDAL ECOSYSTEM
// Rutas de orquestación (REQ-B2-06 a 11, 15 y 18). La base se sustituye por un doble.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
const env = vi.hoisted(() => ({
  FLOWPILOT_SERVICE_TOKEN: "n".repeat(40),
  FLOWPILOT_WORKER_TOKEN: "w".repeat(40),
  JOB_LOCK_TIMEOUT_S: 900,
  NTFY_URL: undefined as string | undefined,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getServerEnv: () => env }));
const runExtraction = vi.hoisted(() => vi.fn());
const runValidation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/server/extraction", () => ({ runExtraction }));
vi.mock("@/lib/server/validation", () => ({ runValidation }));

import { POST as claim } from "@/app/api/jobs/claim/route";
import { POST as release } from "@/app/api/jobs/[id]/release/route";
import { POST as extract } from "@/app/api/steps/extract/route";
import { POST as validate } from "@/app/api/steps/validate/route";
import { POST as failed } from "@/app/api/executions/[id]/failed/route";
import { POST as engineError } from "@/app/api/engine-errors/route";

const EXECUTION = "60000000-0000-4000-8000-000000000001";
const N8N = `Bearer ${env.FLOWPILOT_SERVICE_TOKEN}`;
const WORKER = `Bearer ${env.FLOWPILOT_WORKER_TOKEN}`;

function post(path: string, body: unknown, auth: string | null): NextRequest {
  return new NextRequest(`http://localhost:3100${path}`, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: auth ? { authorization: auth, "content-type": "application/json" } : { "content-type": "application/json" },
  });
}
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
const ok = (data: unknown) => rpc.mockResolvedValueOnce({ data, error: null });

const fetchMock = vi.fn();

beforeEach(() => {
  rpc.mockReset();
  runExtraction.mockReset();
  runValidation.mockReset();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("ok"));
  vi.stubGlobal("fetch", fetchMock);
  env.NTFY_URL = undefined;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("autenticación", () => {
  it.each([
    ["sin token", null],
    ["con token incorrecto", `Bearer ${"x".repeat(40)}`],
    ["con token de otro consumidor", WORKER],
  ])("%s, 401 y sin tocar la base", async (_name, auth) => {
    const res = await extract(post("/api/steps/extract", { executionId: EXECUTION, attempt: 1 }, auth));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("n8n no puede reclamar trabajos", async () => {
    const res = await claim(post("/api/jobs/claim", { workerId: "w1", limit: 1 }, N8N));
    expect(res.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("el worker no puede registrar fallos", async () => {
    const res = await failed(post(`/api/executions/${EXECUTION}/failed`, { attempt: 1, step: "extract", code: "extract_failed" }, WORKER), params({ id: EXECUTION }));
    expect(res.status).toBe(401);
  });
});

describe("validación de entrada", () => {
  it.each([
    ["JSON roto", "{no"],
    ["id que no es uuid", { executionId: "abc", attempt: 1 }],
    ["intento negativo", { executionId: EXECUTION, attempt: -1 }],
    ["campos extra", { executionId: EXECUTION, attempt: 1, extra: "x" }],
  ])("%s, 400 sin tocar la base", async (_name, body) => {
    const res = await extract(post("/api/steps/extract", body, N8N));
    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza un código de error desconocido y el mensaje libre", async () => {
    for (const body of [
      { attempt: 1, step: "extract", code: "otro" },
      { attempt: 1, step: "extract", code: "extract_failed", message: "Factura de Hans Muster" },
    ]) {
      const res = await failed(post(`/api/executions/${EXECUTION}/failed`, body, N8N), params({ id: EXECUTION }));
      expect(res.status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("cola", () => {
  it("reclama con el plazo de bloqueo configurado", async () => {
    ok([{ job_id: 7, execution_id: EXECUTION, attempt: 1 }]);
    const res = await claim(post("/api/jobs/claim", { workerId: "worker-1", limit: 3 }, WORKER));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jobs: [{ jobId: 7, executionId: EXECUTION, attempt: 1 }] });
    expect(rpc).toHaveBeenCalledWith("claim_jobs", { p_worker: "worker-1", p_limit: 3, p_lock_seconds: 900 });
  });

  it("sin trabajos devuelve 200 y lista vacía", async () => {
    ok([]);
    const res = await claim(post("/api/jobs/claim", { workerId: "worker-1", limit: 3 }, WORKER));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jobs: [] });
  });

  it("libera un trabajo; si ya no es vigente, 409", async () => {
    ok(true);
    expect((await release(post("/api/jobs/7/release", { attempt: 1 }, WORKER), params({ id: "7" }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("release_job", { p_job: 7, p_attempt: 1 });
    ok(false);
    expect((await release(post("/api/jobs/7/release", { attempt: 1 }, WORKER), params({ id: "7" }))).status).toBe(409);
  });
});

describe("pasos", () => {
  it("extract delega en la extracción con ejecución e intento", async () => {
    runExtraction.mockResolvedValueOnce({ status: "recorded" });
    const res = await extract(post("/api/steps/extract", { executionId: EXECUTION, attempt: 1 }, N8N));
    expect(res.status).toBe(200);
    expect(runExtraction).toHaveBeenCalledWith({ executionId: EXECUTION, attempt: 1 });
  });

  it.each([
    ["recorded", 200],
    ["duplicate", 200],
    ["blocked", 200],
    ["stale", 409],
    ["error", 500],
  ] as const)("extract con %s responde %i", async (status, code) => {
    runExtraction.mockResolvedValueOnce({ status });
    expect((await extract(post("/api/steps/extract", { executionId: EXECUTION, attempt: 1 }, N8N))).status).toBe(code);
  });

  it("validate delega en la validación y termina en revisión", async () => {
    for (const status of ["finished", "duplicate"]) {
      runValidation.mockResolvedValueOnce({ status });
      const res = await validate(post("/api/steps/validate", { executionId: EXECUTION, attempt: 1 }, N8N));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ next: "review" });
    }
    expect(runValidation).toHaveBeenCalledWith({ executionId: EXECUTION, attempt: 1 });
  });

  it("validate con stale, 409; con error, 500", async () => {
    runValidation.mockResolvedValueOnce({ status: "error" });
    expect((await validate(post("/api/steps/validate", { executionId: EXECUTION, attempt: 1 }, N8N))).status).toBe(500);
    runValidation.mockResolvedValueOnce({ status: "stale" });
    expect((await validate(post("/api/steps/validate", { executionId: EXECUTION, attempt: 1 }, N8N))).status).toBe(409);
  });

  it("si falla la base, 500 genérico", async () => {
    runValidation.mockRejectedValueOnce(new Error("detalle interno"));
    const res = await validate(post("/api/steps/validate", { executionId: EXECUTION, attempt: 1 }, N8N));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal" });
  });
});

describe("fallos y avisos", () => {
  const body = { attempt: 1, step: "extract", code: "extract_failed" };
  const send = () => failed(post(`/api/executions/${EXECUTION}/failed`, body, N8N), params({ id: EXECUTION }));

  it("aplica la política de la base y no avisa si queda reintento", async () => {
    env.NTFY_URL = "https://ntfy.example/flowpilot";
    ok("retry");
    const res = await send();
    expect(await res.json()).toEqual({ result: "retry" });
    expect(rpc).toHaveBeenCalledWith("fail_attempt", { p_execution: EXECUTION, p_attempt: 1, p_step: "extract", p_error: "extract_failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("al fallar definitivamente avisa solo con ids y código", async () => {
    env.NTFY_URL = "https://ntfy.example/flowpilot";
    ok("failed");
    await send();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://ntfy.example/flowpilot");
    expect(init.body).toBe(`Ejecución fallida ${EXECUTION} (extract_failed)`);
  });

  it("sin NTFY_URL no hay aviso y deja un log con ids", async () => {
    ok("failed");
    expect((await send()).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith("[notify] ejecución fallida", { executionId: EXECUTION, code: "extract_failed" });
  });

  it("si el aviso falla, la transición se mantiene y queda log", async () => {
    env.NTFY_URL = "https://ntfy.example/flowpilot";
    fetchMock.mockRejectedValue(new Error("caído"));
    ok("failed");
    const res = await send();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ result: "failed" });
    expect(console.error).toHaveBeenCalledWith("[notify] aviso no enviado", { executionId: EXECUTION, code: "extract_failed" });
  });

  it("un aviso repetido no notifica; uno antiguo da 409", async () => {
    env.NTFY_URL = "https://ntfy.example/flowpilot";
    ok("duplicate");
    expect((await send()).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    ok("stale");
    expect((await send()).status).toBe(409);
  });
});

describe("errores del motor", () => {
  const valid = { n8nExecutionId: "123", workflowId: "fpDocumentsA00001", node: "Reportar fallo" };

  it("deja log con ids y no toca ninguna ejecución", async () => {
    const res = await engineError(post("/api/engine-errors", valid, N8N));
    expect(res.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith("[engine-error]", valid);
  });

  it("rechaza cualquier campo extra, como el error completo", async () => {
    const res = await engineError(post("/api/engine-errors", { ...valid, error: { stack: "..." } }, N8N));
    expect(res.status).toBe(400);
    expect(console.error).not.toHaveBeenCalled();
  });
});
