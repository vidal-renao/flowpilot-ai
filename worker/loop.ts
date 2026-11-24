// © 2026 VIDAL ECOSYSTEM
// Worker de la cola (spec 002, ADR-0008): reclama por la API y dispara n8n.
// Sin credenciales de base de datos ni claves de IA. Los logs solo llevan ids.
import { hostname } from "node:os";
import { z } from "zod";

const configSchema = z.object({
  API_BASE_URL: z.url(),
  FLOWPILOT_WORKER_TOKEN: z.string().min(32),
  N8N_TRIGGER_URL: z.url(),
  N8N_TRIGGER_TOKEN: z.string().min(32),
  WORKER_ID: z.string().regex(/^[\w.-]{1,80}$/).default(() => hostname()),
  WORKER_POLL_INTERVAL_S: z.coerce.number().int().positive().max(3600).default(10),
  WORKER_BATCH_SIZE: z.coerce.number().int().min(1).max(20).default(5),
});

export type WorkerConfig = z.infer<typeof configSchema>;

export function parseWorkerConfig(source: Record<string, string | undefined>): WorkerConfig {
  const result = configSchema.safeParse(source);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Variables de entorno inválidas o ausentes: ${keys.join(", ")}`);
  }
  return result.data;
}

const claimResponse = z.object({
  jobs: z.array(z.object({ jobId: z.number().int().positive(), executionId: z.uuid(), attempt: z.number().int().positive() })),
});

type Job = z.infer<typeof claimResponse>["jobs"][number];
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type CycleResult = { apiOk: boolean; claimed: number };

const API_TIMEOUT_MS = 30_000;
const TRIGGER_TIMEOUT_MS = 10_000;
const MAX_WAIT_MS = 60_000;

function apiRequest(config: WorkerConfig, body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { authorization: `Bearer ${config.FLOWPILOT_WORKER_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  };
}

async function claim(config: WorkerConfig, fetcher: Fetcher): Promise<Job[] | null> {
  try {
    const res = await fetcher(
      `${config.API_BASE_URL}/api/jobs/claim`,
      apiRequest(config, { workerId: config.WORKER_ID, limit: config.WORKER_BATCH_SIZE }),
    );
    if (!res.ok) {
      console.error("[worker] reclamo fallido", { status: res.status });
      return null;
    }
    const parsed = claimResponse.safeParse(await res.json());
    if (!parsed.success) {
      console.error("[worker] respuesta de reclamo no válida", {});
      return null;
    }
    return parsed.data.jobs;
  } catch {
    console.error("[worker] API no disponible", {});
    return null;
  }
}

async function trigger(config: WorkerConfig, job: Job, fetcher: Fetcher): Promise<number | null> {
  try {
    const res = await fetcher(config.N8N_TRIGGER_URL, {
      method: "POST",
      headers: { "x-flowpilot-trigger": config.N8N_TRIGGER_TOKEN, "content-type": "application/json" },
      body: JSON.stringify({ executionId: job.executionId, attempt: job.attempt }),
      signal: AbortSignal.timeout(TRIGGER_TIMEOUT_MS),
    });
    return res.status;
  } catch {
    return null;
  }
}

async function release(config: WorkerConfig, job: Job, fetcher: Fetcher): Promise<void> {
  const { jobId, executionId, attempt } = job;
  try {
    const res = await fetcher(`${config.API_BASE_URL}/api/jobs/${jobId}/release`, apiRequest(config, { attempt }));
    // 409: el trabajo ya no es vigente, nada que liberar.
    if (!res.ok && res.status !== 409) {
      console.error("[worker] liberación fallida", { jobId, executionId, attempt, status: res.status });
    }
  } catch {
    console.error("[worker] liberación fallida", { jobId, executionId, attempt, status: 0 });
  }
}

/** Un ciclo nunca lanza. Si no se puede liberar un trabajo, lo recupera el bloqueo caducado. */
export async function runCycle(config: WorkerConfig, fetcher: Fetcher): Promise<CycleResult> {
  const jobs = await claim(config, fetcher);
  if (!jobs) return { apiOk: false, claimed: 0 };

  for (const job of jobs) {
    const status = await trigger(config, job, fetcher);
    if (status === null || status < 200 || status >= 300) {
      console.error("[worker] n8n no aceptó el trabajo", { jobId: job.jobId, executionId: job.executionId, attempt: job.attempt, status: status ?? 0 });
      await release(config, job, fetcher);
    }
  }
  return { apiOk: true, claimed: jobs.length };
}

export async function runLoop(options: {
  config: WorkerConfig;
  signal: AbortSignal;
  cycle: () => Promise<CycleResult>;
  wait: (ms: number) => Promise<void>;
}): Promise<void> {
  const interval = options.config.WORKER_POLL_INTERVAL_S * 1000;
  let failures = 0;
  let idleCycles = 0;
  while (!options.signal.aborted) {
    const { apiOk, claimed } = await options.cycle();
    failures = apiOk ? 0 : failures + 1;
    idleCycles = apiOk && claimed === 0 ? idleCycles + 1 : 0;
    if (options.signal.aborted) return;

    const backoffCycles = apiOk ? idleCycles : failures;
    await options.wait(backoffCycles === 0 ? interval : Math.min(interval * 2 ** backoffCycles, MAX_WAIT_MS));
  }
}
