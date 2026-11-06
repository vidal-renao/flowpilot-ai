// © 2026 VIDAL ECOSYSTEM
// Punto de entrada del worker. Se ejecuta con Node 22 y tipos eliminados: `node worker/index.ts`.
import { setTimeout as sleep } from "node:timers/promises";
import { parseWorkerConfig, runCycle, runLoop } from "./loop.ts";

const config = parseWorkerConfig(process.env);
const stop = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => stop.abort());
}

await runLoop({
  config,
  signal: stop.signal,
  cycle: () => runCycle(config, fetch),
  wait: (ms) => sleep(ms, undefined, { signal: stop.signal }).catch(() => undefined),
});
