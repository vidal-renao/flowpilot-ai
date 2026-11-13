// © 2026 VIDAL ECOSYSTEM
// E2E del selector de idioma personal: manda sobre el idioma del navegador y se recuerda.
import { expect, test } from "@playwright/test";
import { entrar, reiniciarDatos } from "./apoyo.ts";

test.describe("Selector de idioma", () => {
  test("impide que el traductor del navegador toque la página", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("translate", "no");
    await expect(page.locator('meta[name="google"]')).toHaveAttribute("content", "notranslate");
  });

  test("cambia el idioma de la pantalla de acceso y lo recuerda", async ({ page, request }) => {
    await reiniciarDatos(request);
    await page.goto("/login");
    // El navegador de la prueba pide es-CH: sin elegir nada, español.
    await expect(page.getByLabel("Contraseña")).toBeVisible();

    await page.getByRole("button", { name: "DE", exact: true }).click();
    await expect(page.getByLabel("Passwort")).toBeVisible();
    await expect(page.getByRole("button", { name: "DE", exact: true })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page.getByLabel("Password")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Password")).toBeVisible();
  });

  test("la elección vale también dentro de un espacio de trabajo", async ({ page, request }) => {
    await reiniciarDatos(request);
    await entrar(page);
    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Workspaces" })).toBeVisible();
  });
});
