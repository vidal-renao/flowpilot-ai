// © 2026 VIDAL ECOSYSTEM
// Toda pantalla lleva el copyright y la versión de package.json.
import { expect, test } from "@playwright/test";
import pkg from "../../package.json" with { type: "json" };
import { entrar, reiniciarDatos, RUTA } from "./apoyo.ts";

const PIE = `© 2026 VIDAL ECOSYSTEM · FlowPilot AI v${pkg.version}`;

test("el pie se ve sin sesión y dentro de un espacio", async ({ page, request }) => {
  await reiniciarDatos(request);
  await page.goto("/login");
  await expect(page.getByRole("contentinfo")).toHaveText(PIE);

  await entrar(page);
  for (const ruta of [RUTA.panel, RUTA.bandeja, RUTA.ejecuciones]) {
    await page.goto(ruta);
    await expect(page.getByRole("contentinfo")).toHaveText(PIE);
  }
});
