// © 2026 VIDAL ECOSYSTEM
// Apoyo del E2E: datos limpios y sesión abierta por la pantalla de acceso de verdad.
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { DOC, STUB_USER, STUB_WORKSPACE } from "./stub/fixtures.mts";
import { STUB_URL } from "./stub/puertos.mts";

export { DOC, STUB_USER, STUB_WORKSPACE };

export const WS = STUB_WORKSPACE.id;

export const RUTA = {
  panel: `/panel/${WS}`,
  bandeja: `/panel/${WS}/revision`,
  detalle: (documentId: string) => `/panel/${WS}/revision/${documentId}`,
  ejecuciones: `/panel/${WS}/ejecuciones`,
  csv: `/api/exports/${WS}/csv`,
} as const;

/** Vuelve a sembrar el doble: cada test parte de los mismos datos. */
export async function reiniciarDatos(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${STUB_URL}/__stub/reset`);
  expect(response.ok(), "el doble de Supabase debe responder al reinicio").toBeTruthy();
}

/** Entra por `/login` con el formulario real: la cookie de sesión la pone la aplicación. */
export async function entrar(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(STUB_USER.email);
  await page.getByLabel("Contraseña").fill(STUB_USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Espacios de trabajo" })).toBeVisible();
}

/**
 * Mensaje de error de la pantalla. Se busca el `<p role="alert">` de la aplicación y no
 * `getByRole("alert")` a secas, porque Next monta además su propio anunciador de rutas
 * (`#__next-route-announcer__`), que también lleva `role="alert"` y está vacío.
 */
export function alerta(page: Page) {
  return page.locator('p[role="alert"]');
}

/** Filas de una tabla del doble, para comprobar lo que la interfaz no muestra (auditoría). */
export async function filas(request: APIRequestContext, table: string): Promise<Record<string, unknown>[]> {
  const response = await request.get(`${STUB_URL}/__stub/db?table=${table}`);
  expect(response.ok()).toBeTruthy();
  const body: unknown = await response.json();
  return Array.isArray(body) ? body.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null) : [];
}
