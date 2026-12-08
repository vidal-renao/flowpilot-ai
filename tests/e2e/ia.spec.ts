// © 2026 VIDAL ECOSYSTEM
// E2E de la sección de IA del espacio: con el proveedor `local` no puede anunciar proveedores externos.
import { expect, test } from "@playwright/test";
import { entrar, reiniciarDatos, RUTA } from "./apoyo.ts";

test.describe("Sección de IA del espacio", () => {
  test("con proveedor local dice que nada se envía a una IA externa y deja retirar un consentimiento antiguo", async ({
    page,
    request,
  }) => {
    await reiniciarDatos(request);
    await entrar(page);
    await page.goto(RUTA.panel);

    await expect(page.getByText("no se usa ningún proveedor de IA externo")).toBeVisible();
    await expect(page.getByText(/OpenAI|Anthropic/)).toHaveCount(0);
    // El doble siembra el espacio con un consentimiento dado: se puede retirar.
    await expect(page.getByRole("button", { name: "Retirar consentimiento" })).toBeVisible();
    // El doble no admite escribir en tablas: el caso sin consentimiento lo cubre el test unitario.
    await expect(page.getByRole("button", { name: /Acepto el uso/ })).toHaveCount(0);
  });
});
