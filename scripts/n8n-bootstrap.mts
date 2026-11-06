#!/usr/bin/env node
// © 2026 VIDAL ECOSYSTEM
// Deja n8n listo sin usar el editor: credenciales, workflows y publicación (REQ-B2-14).
// Uso, con el compose arrancado: npm run n8n:bootstrap
// Antes comprueba que los tokens coinciden con .env.local (incidente de T9).
// El token solo viaja por stdin a un archivo temporal del contenedor, que se borra siempre.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { z } from "zod";

export const WORKFLOW_IDS = ["fpErrorsC0000001", "fpDocumentsA0001"];

const COMPOSE = ["compose", "-f", "docker/compose.dev.yml"];
const TEMP_FILE = "/tmp/flowpilot-credentials.json";
const tokens = z.object({
  FLOWPILOT_SERVICE_TOKEN: z.string().min(32),
  N8N_TRIGGER_TOKEN: z.string().min(32),
});

export function buildCredentials(source: Record<string, string | undefined>) {
  const parsed = tokens.safeParse(source);
  if (!parsed.success) {
    const keys = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Variables ausentes o demasiado cortas en docker/.env: ${keys.join(", ")}`);
  }
  return [
    {
      id: "fpCredApi0000001",
      name: "FlowPilot API",
      type: "httpHeaderAuth",
      data: { name: "Authorization", value: `Bearer ${parsed.data.FLOWPILOT_SERVICE_TOKEN}` },
    },
    {
      id: "fpCredTrigger001",
      name: "FlowPilot Trigger",
      type: "httpHeaderAuth",
      data: { name: "X-FlowPilot-Trigger", value: parsed.data.N8N_TRIGGER_TOKEN },
    },
  ];
}

type EnvMap = Record<string, string | undefined>;

/** Compara los tokens de docker/.env con .env.local. Devuelve problemas sin incluir valores. */
export function checkTokens(dockerEnv: EnvMap, localEnv: EnvMap): string[] {
  const problems: string[] = [];
  for (const key of ["FLOWPILOT_SERVICE_TOKEN", "FLOWPILOT_WORKER_TOKEN"] as const) {
    if (!dockerEnv[key] || dockerEnv[key] !== localEnv[key]) {
      problems.push(`${key} no coincide entre docker/.env y .env.local`);
    }
  }
  const keys = ["FLOWPILOT_SERVICE_TOKEN", "FLOWPILOT_WORKER_TOKEN", "N8N_TRIGGER_TOKEN"] as const;
  keys.forEach((a, i) =>
    keys.slice(i + 1).forEach((b) => {
      if (dockerEnv[a] && dockerEnv[a] === dockerEnv[b]) problems.push(`${a} y ${b} deben ser distintos`);
    }),
  );
  return problems;
}

function docker(args: string[], input?: string): void {
  const result = spawnSync("docker", [...COMPOSE, ...args], { input, stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"] });
  if (result.status !== 0) throw new Error(`Falló: docker compose ${args[0]} ${args[2] ?? ""}`);
}

function main(): void {
  const env = parseEnv(readFileSync("docker/.env", "utf8"));
  const credentials = buildCredentials(env);
  if (!existsSync(".env.local")) throw new Error("Falta .env.local: la app y n8n deben compartir tokens.");
  const problems = checkTokens(env, parseEnv(readFileSync(".env.local", "utf8")));
  if (problems.length > 0) throw new Error(`Tokens incoherentes (ver docs/runbooks/rotar-tokens.md):\n- ${problems.join("\n- ")}`);

  docker(["exec", "-T", "n8n", "sh", "-c", `umask 077; cat > ${TEMP_FILE}`], JSON.stringify(credentials));
  try {
    docker(["exec", "-T", "n8n", "n8n", "import:credentials", `--input=${TEMP_FILE}`]);
  } finally {
    docker(["exec", "-T", "n8n", "rm", "-f", TEMP_FILE]);
  }

  // Importar despublica: siempre se publican todos.
  docker(["exec", "-T", "n8n", "n8n", "import:workflow", "--separate", "--input=/home/node/workflows"]);
  for (const id of WORKFLOW_IDS) {
    docker(["exec", "-T", "n8n", "n8n", "publish:workflow", `--id=${id}`]);
  }
  docker(["restart", "n8n"]);
  console.log("n8n listo: credenciales importadas y workflows publicados.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
