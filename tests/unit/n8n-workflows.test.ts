// © 2026 VIDAL ECOSYSTEM
// Workflows versionados: sin secretos, sin reintentos propios y con el contrato de la API (REQ-B2-12 a 14).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCredentials, checkTokens, composeArgs, WORKFLOW_IDS } from "@/scripts/n8n-bootstrap.mts";

type Node = {
  name: string;
  type: string;
  onError?: string;
  retryOnFail?: boolean;
  credentials?: Record<string, { id: string; name: string }>;
  parameters: { url?: string; body?: string; authentication?: string; options?: { timeout?: number } };
};
type Workflow = { id: string; active: boolean; settings: { errorWorkflow?: string }; nodes: Node[] };

const dir = join(process.cwd(), "n8n/workflows");
const files = readdirSync(dir).filter((file) => file.endsWith(".json"));
const raw = (file: string) => readFileSync(join(dir, file), "utf8");
const load = (file: string): Workflow => JSON.parse(raw(file));
const http = (workflow: Workflow) => workflow.nodes.filter((node) => node.type === "n8n-nodes-base.httpRequest");

const a = load("documents-a.json");
const c = load("errors-c.json");

describe.each(files)("%s", (file) => {
  it("no contiene tokens ni credenciales en claro", () => {
    expect(raw(file)).not.toMatch(/Bearer|sk-[\w-]{10,}|sb_secret_|whsec_|eyJ[\w-]{10,}|[a-f0-9]{32,}/);
    for (const node of load(file).nodes) {
      for (const credential of Object.values(node.credentials ?? {})) {
        expect(Object.keys(credential).sort()).toEqual(["id", "name"]);
      }
    }
  });

  it("no reintenta por su cuenta y usa la credencial de la API", () => {
    for (const node of http(load(file))) {
      expect(node.retryOnFail).toBeUndefined();
      expect(node.parameters.authentication).toBe("genericCredentialType");
      expect(node.credentials?.httpHeaderAuth?.id).toBe("fpCredApi0000001");
      expect(node.parameters.options?.timeout).toBe(300000);
    }
  });

  it("su id está en la lista que publica el script de arranque", () => {
    expect(WORKFLOW_IDS).toContain(load(file).id);
  });
});

describe("workflow A", () => {
  it("usa C como workflow de errores", () => {
    expect(a.settings.errorWorkflow).toBe(c.id);
  });

  it("el webhook exige cabecera y no envía el documento a ningún paso", () => {
    const webhook = a.nodes.find((node) => node.name === "Webhook");
    expect(webhook?.parameters.authentication).toBe("headerAuth");
    expect(webhook?.credentials?.httpHeaderAuth?.id).toBe("fpCredTrigger001");
    expect(raw("documents-a.json")).not.toMatch(/binary|\$binary|\.pdf/);
  });

  it("extract y validate desvían el fallo a su aviso", () => {
    for (const name of ["Extract", "Validate"]) {
      expect(a.nodes.find((node) => node.name === name)?.onError).toBe("continueErrorOutput");
    }
    expect(raw("documents-a.json")).toContain("code: 'extract_failed'");
    expect(raw("documents-a.json")).toContain("code: 'validate_failed'");
  });
});

describe("workflow C", () => {
  it("envía solo ids y nunca el error completo", () => {
    const body = http(c)[0]?.parameters.body ?? "";
    expect(body).toContain("n8nExecutionId");
    expect(body).not.toMatch(/execution\.error|\$json\)|JSON\.stringify\(\$json/);
  });
});

describe("buildCredentials", () => {
  const env = { FLOWPILOT_SERVICE_TOKEN: "s".repeat(40), N8N_TRIGGER_TOKEN: "t".repeat(40) };

  it("genera las dos credenciales con sus cabeceras", () => {
    expect(buildCredentials(env)).toEqual([
      { id: "fpCredApi0000001", name: "FlowPilot API", type: "httpHeaderAuth", data: { name: "Authorization", value: `Bearer ${env.FLOWPILOT_SERVICE_TOKEN}` } },
      { id: "fpCredTrigger001", name: "FlowPilot Trigger", type: "httpHeaderAuth", data: { name: "X-FlowPilot-Trigger", value: env.N8N_TRIGGER_TOKEN } },
    ]);
  });

  it("falla sin mostrar valores si falta o es corto un token", () => {
    expect(() => buildCredentials({ ...env, N8N_TRIGGER_TOKEN: "corto-secreto" })).toThrow(/N8N_TRIGGER_TOKEN/);
    expect(() => buildCredentials({ ...env, N8N_TRIGGER_TOKEN: "corto-secreto" })).not.toThrow(/corto-secreto/);
  });
});

describe("checkTokens", () => {
  const svc = "s".repeat(64);
  const worker = "w".repeat(43);
  const trigger = "t".repeat(43);
  const docker = { FLOWPILOT_SERVICE_TOKEN: svc, FLOWPILOT_WORKER_TOKEN: worker, N8N_TRIGGER_TOKEN: trigger };
  const local = { FLOWPILOT_SERVICE_TOKEN: svc, FLOWPILOT_WORKER_TOKEN: worker };

  it("sin problemas cuando coinciden y son distintos", () => {
    expect(checkTokens(docker, local)).toEqual([]);
  });

  it("detecta el token de servicio distinto entre archivos (incidente de T9)", () => {
    expect(checkTokens({ ...docker, FLOWPILOT_SERVICE_TOKEN: "x".repeat(43) }, local)).toEqual([
      "FLOWPILOT_SERVICE_TOKEN no coincide entre docker/.env y .env.local",
    ]);
  });

  it("detecta el token del worker distinto o ausente en .env.local", () => {
    expect(checkTokens(docker, { FLOWPILOT_SERVICE_TOKEN: svc })).toEqual([
      "FLOWPILOT_WORKER_TOKEN no coincide entre docker/.env y .env.local",
    ]);
  });

  it("detecta tokens repetidos entre consumidores", () => {
    expect(checkTokens({ ...docker, N8N_TRIGGER_TOKEN: worker }, local)).toEqual([
      "FLOWPILOT_WORKER_TOKEN y N8N_TRIGGER_TOKEN deben ser distintos",
    ]);
  });

  it("nunca incluye valores en los mensajes", () => {
    const problems = checkTokens({ ...docker, FLOWPILOT_SERVICE_TOKEN: "secreto-distinto".repeat(3) }, local).join(" ");
    expect(problems).not.toContain("secreto-distinto");
    expect(problems).not.toContain(svc);
  });

  it("en un servidor sin la app (--sin-app) no compara con .env.local (REQ-008-04)", () => {
    expect(checkTokens(docker, null)).toEqual([]);
    expect(checkTokens({ N8N_TRIGGER_TOKEN: trigger }, null)).toEqual([
      "FLOWPILOT_SERVICE_TOKEN falta en docker/.env",
      "FLOWPILOT_WORKER_TOKEN falta en docker/.env",
    ]);
  });

  it("sigue exigiendo tokens distintos sin la app", () => {
    expect(checkTokens({ ...docker, N8N_TRIGGER_TOKEN: worker }, null)).toEqual([
      "FLOWPILOT_WORKER_TOKEN y N8N_TRIGGER_TOKEN deben ser distintos",
    ]);
  });
});

describe("composeArgs", () => {
  it("usa el compose de desarrollo por defecto y acepta el remoto (REQ-008-04)", () => {
    expect(composeArgs(undefined)).toEqual(["compose", "-f", "docker/compose.dev.yml"]);
    expect(composeArgs("")).toEqual(["compose", "-f", "docker/compose.dev.yml"]);
    expect(composeArgs("docker/compose.remote.yml")).toEqual(["compose", "-f", "docker/compose.remote.yml"]);
  });
});
