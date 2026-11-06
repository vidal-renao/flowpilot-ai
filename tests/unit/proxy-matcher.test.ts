// © 2026 VIDAL ECOSYSTEM
// Las rutas de servicio no pasan por el proxy de sesión (plan de la spec 002).
import { describe, expect, it } from "vitest";
import { config } from "@/proxy";

const pattern = config.matcher[0];
if (!pattern) throw new Error("sin matcher");
const matches = (path: string) => new RegExp(`^${pattern}$`).test(path);

describe("matcher del proxy", () => {
  it.each(["/api/jobs/claim", "/api/jobs/1/release", "/api/steps/extract", "/api/executions/abc/failed", "/api/engine-errors", "/api/health"])(
    "excluye %s",
    (path) => {
      expect(matches(path)).toBe(false);
    },
  );

  it.each(["/panel", "/login", "/api/webhooks/abc", "/api/documents/abc/pdf"])("mantiene %s", (path) => {
    expect(matches(path)).toBe(true);
  });
});
