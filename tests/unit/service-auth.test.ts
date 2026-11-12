// © 2026 VIDAL ECOSYSTEM
// Tokens de servicio por consumidor (REQ-B2-06 y REQ-B2-17, ADR-0008).
import { describe, expect, it } from "vitest";
import { isAuthorized, type ServiceTokens } from "@/lib/server/service-auth";

const N8N = "n".repeat(40);
const N8N_OLD = "o".repeat(40);
const WORKER = "w".repeat(40);
const WORKER_OLD = "p".repeat(40);

const tokens: ServiceTokens = {
  FLOWPILOT_SERVICE_TOKEN: N8N,
  FLOWPILOT_WORKER_TOKEN: WORKER,
};

describe("isAuthorized", () => {
  it("acepta el token de su consumidor", () => {
    expect(isAuthorized(`Bearer ${N8N}`, "n8n", tokens)).toBe(true);
    expect(isAuthorized(`Bearer ${WORKER}`, "worker", tokens)).toBe(true);
  });

  it("n8n no puede usar rutas del worker ni al revés", () => {
    expect(isAuthorized(`Bearer ${N8N}`, "worker", tokens)).toBe(false);
    expect(isAuthorized(`Bearer ${WORKER}`, "n8n", tokens)).toBe(false);
  });

  it.each([
    ["sin cabecera", null],
    ["vacía", ""],
    ["sin esquema", N8N],
    ["otro esquema", `Basic ${N8N}`],
    ["token incorrecto", `Bearer ${"x".repeat(40)}`],
    ["token parcial", `Bearer ${N8N.slice(0, 20)}`],
    ["token con sufijo", `Bearer ${N8N}x`],
    ["sin token", "Bearer "],
  ])("rechaza %s", (_name, header) => {
    expect(isAuthorized(header, "n8n", tokens)).toBe(false);
  });

  it("durante la rotación valen el actual y el anterior", () => {
    const rotating: ServiceTokens = {
      ...tokens,
      FLOWPILOT_SERVICE_TOKEN_PREVIOUS: N8N_OLD,
      FLOWPILOT_WORKER_TOKEN_PREVIOUS: WORKER_OLD,
    };
    expect(isAuthorized(`Bearer ${N8N}`, "n8n", rotating)).toBe(true);
    expect(isAuthorized(`Bearer ${N8N_OLD}`, "n8n", rotating)).toBe(true);
    expect(isAuthorized(`Bearer ${WORKER_OLD}`, "worker", rotating)).toBe(true);
  });

  it("retirado el anterior, deja de valer", () => {
    expect(isAuthorized(`Bearer ${N8N_OLD}`, "n8n", tokens)).toBe(false);
  });

  it("sin token configurado para el consumidor, siempre rechaza", () => {
    const none: ServiceTokens = { FLOWPILOT_SERVICE_TOKEN: N8N };
    expect(isAuthorized("Bearer ", "worker", none)).toBe(false);
    expect(isAuthorized("Bearer undefined", "worker", none)).toBe(false);
  });
});

describe("isAuthorized · mantenimiento", () => {
  const MAINT = "m".repeat(40);
  const MAINT_OLD = "q".repeat(40);
  const all: ServiceTokens = { ...tokens, FLOWPILOT_MAINTENANCE_TOKEN: MAINT };

  it("solo vale el token de mantenimiento", () => {
    expect(isAuthorized(`Bearer ${MAINT}`, "maintenance", all)).toBe(true);
    expect(isAuthorized(`Bearer ${WORKER}`, "maintenance", all)).toBe(false);
    expect(isAuthorized(`Bearer ${N8N}`, "maintenance", all)).toBe(false);
    expect(isAuthorized(`Bearer ${MAINT}`, "worker", all)).toBe(false);
    expect(isAuthorized(`Bearer ${MAINT}`, "n8n", all)).toBe(false);
  });

  it("sin token configurado, la ruta rechaza todo", () => {
    expect(isAuthorized(`Bearer ${MAINT}`, "maintenance", tokens)).toBe(false);
  });

  it("durante la rotación valen el actual y el anterior", () => {
    const rotating = { ...all, FLOWPILOT_MAINTENANCE_TOKEN_PREVIOUS: MAINT_OLD };
    expect(isAuthorized(`Bearer ${MAINT_OLD}`, "maintenance", rotating)).toBe(true);
    expect(isAuthorized(`Bearer ${MAINT_OLD}`, "maintenance", all)).toBe(false);
  });
});
