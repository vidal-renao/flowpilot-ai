// © 2026 VIDAL ECOSYSTEM
// E2E de la spec 005 (T7). Un solo navegador (Chromium) y la aplicación arrancada desde aquí.
//
// Dos servidores, en este orden lógico:
//   1. el doble de Supabase (`tests/e2e/stub/`), que imita GoTrue, PostgREST y Storage en memoria;
//   2. la aplicación en modo producción (`next build` + `next start`), apuntando al doble.
//
// Nunca se habla con Supabase Zúrich: el proyecto es compartido y está en producción.
// Todas las claves de aquí son de pega y no abren nada.
import { defineConfig, devices } from "@playwright/test";
import { APP_URL, STUB_PORT, STUB_URL } from "./tests/e2e/stub/puertos.mts";

/** Entorno del servidor Next: todo apunta al doble y nada tiene valor real. */
const appEnv: Record<string, string> = {
  NEXT_PUBLIC_SUPABASE_URL: STUB_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_doble_e2e_0001",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_doble_e2e_sin_valor_real_0001",
  // El doble responde 503 a `flowpilot-embed`: el E2E no llama a ninguna Edge Function.
  SUPABASE_EDGE_URL: `${STUB_URL}/functions/v1`,
  AI_PROVIDER: "local",
  AI_MIN_CONFIDENCE: "0.8",
  FLOWPILOT_SERVICE_TOKEN: "token-de-servicio-solo-para-el-e2e-0001",
  FLOWPILOT_WORKER_TOKEN: "token-de-worker-solo-para-el-e2e-00001",
  FLOWPILOT_SECRETS_KEY: "Zmxvd3BpbG90LWUyZS1kb2JsZS1jbGF2ZS0zMmJ5dGU=",
  NEXT_TELEMETRY_DISABLED: "1",
};

export default defineConfig({
  testDir: "./tests/e2e",
  // `.spec.ts` y no `.test.ts`: así Vitest (`tests/**/*.test.ts`) no intenta ejecutarlos.
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  outputDir: "tests/e2e/.resultados",
  use: {
    baseURL: APP_URL,
    // REQ-B5-13: las pantallas se prueban a 1280 px.
    viewport: { width: 1280, height: 800 },
    locale: "es-CH",
    timezoneId: "Europe/Zurich",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node --disable-warning=ExperimentalWarning tests/e2e/stub/server.mts",
      url: `${STUB_URL}/__stub/health`,
      reuseExistingServer: !process.env.CI,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 30_000,
      env: { FLOWPILOT_STUB_PORT: String(STUB_PORT) },
    },
    {
      // Modo producción, no `next dev`: es la mitigación del riesgo R1 de la spec 005.
      command: "npm run build && npm run start",
      url: `${APP_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 300_000,
      env: appEnv,
    },
  ],
});
