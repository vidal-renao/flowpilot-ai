// © 2026 VIDAL ECOSYSTEM
// E2E de la spec 009: tras subir un PDF se ve avanzar la ejecución sin recargar.
// El doble no tiene worker ni n8n: el test marca el estado de la ejecución (simulado).
import { expect, test } from "@playwright/test";
import { entrar, reiniciarDatos, RUTA } from "./apoyo.ts";
import { STUB_URL } from "./stub/puertos.mts";

test.beforeEach(async ({ page, request }) => {
  await reiniciarDatos(request);
  await entrar(page);
});

async function subir(page: import("@playwright/test").Page) {
  await page.goto(RUTA.panel);
  await page.locator('input[type="file"]').setInputFiles({
    name: "prueba.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% factura ficticia\n"),
  });
  await page.getByRole("button", { name: "Subir PDF" }).click();
  await expect(page.getByText("Documento recibido y en cola.")).toBeVisible();
}

test("la pantalla avanza sola hasta ofrecer la revisión (REQ-009-01, 03)", async ({ page, request }) => {
  await subir(page);
  const paso = page.locator('li[aria-current="step"]');
  await expect(paso).toHaveText(/En cola/);

  await request.post(`${STUB_URL}/__stub/execution?status=en_curso`);
  await expect(paso).toHaveText(/Procesando/);

  await request.post(`${STUB_URL}/__stub/execution?status=completado`);
  await expect(page.getByText("El documento está listo para revisar.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Revisar ahora →" })).toHaveAttribute("href", /\/revision\/[0-9a-f-]{36}$/);
});

test("un fallo se dice y enlaza a las ejecuciones (REQ-009-03)", async ({ page, request }) => {
  await subir(page);
  await request.post(`${STUB_URL}/__stub/execution?status=fallido&attempt=4`);
  await expect(page.getByText("El procesado ha fallado.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ejecuciones →" }).last()).toHaveAttribute("href", RUTA.ejecuciones);
});
