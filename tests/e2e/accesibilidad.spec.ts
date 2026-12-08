// © 2026 VIDAL ECOSYSTEM
// REQ-B5-13: el detalle de revisión se recorre y se opera con el teclado, a 1280 px.
import { expect, test, type Page } from "@playwright/test";
import { alerta, DOC, RUTA, entrar, filas, reiniciarDatos } from "./apoyo.ts";

const IBAN_CAMBIADO =
  "El IBAN es distinto del de la última factura de este proveedor. Confírmalo con el proveedor antes de aprobar";

/** Descriptor estable del elemento con el foco: no depende de los textos traducidos. */
async function conFoco(page: Page): Promise<string> {
  return page.evaluate(() => {
    const activo = document.activeElement;
    if (activo === null) return "ninguno";
    const etiqueta = activo.tagName.toLowerCase();
    const nombre = activo.getAttribute("name") ?? "";
    const conValor = etiqueta === "button" || activo.getAttribute("type") === "checkbox";
    const valor = conValor ? (activo.getAttribute("value") ?? "") : "";
    if (valor !== "") return `${etiqueta}[${nombre}=${valor}]`;
    // Los botones sin `value` se distinguen por su tipo: `submit` envía, `button` no.
    if (etiqueta === "button") return `button[type=${activo.getAttribute("type") ?? "submit"}]`;
    return `${etiqueta}[${nombre}]`;
  });
}

/**
 * Recorre con el tabulador y devuelve los controles distintos por los que pasa el foco.
 * Se colapsan las repeticiones seguidas porque Chromium reparte los `input type="date"`
 * en tres paradas internas (día, mes y año): son del navegador, no de la interfaz.
 */
async function recorrer(page: Page, hasta: string, maximo = 40): Promise<string[]> {
  const orden: string[] = [];
  for (let paso = 0; paso < maximo; paso += 1) {
    await page.keyboard.press("Tab");
    const actual = await conFoco(page);
    if (orden.at(-1) !== actual) orden.push(actual);
    if (actual === hasta) return orden;
  }
  throw new Error(`el foco no llegó a ${hasta} en ${maximo} tabulaciones; recorrido: ${orden.join(" → ")}`);
}

test.beforeEach(async ({ page, request }) => {
  await reiniciarDatos(request);
  await entrar(page);
});

test("el formulario de revisión se recorre con el tabulador en orden (REQ-B5-13)", async ({ page }) => {
  await page.goto(RUTA.detalle(DOC.corregir));
  await expect(page.getByRole("heading", { name: "factura-wartung.pdf" })).toBeVisible();

  // Se arranca en el primer campo: el marco del PDF queda antes y lo gestiona el visor
  // del navegador, que no es parte de la interfaz de FlowPilot.
  await page.locator('input[name="supplier_name"]').focus();
  expect(await conFoco(page)).toBe("input[supplier_name]");

  // Se tabula hasta el botón de rechazar, que es el último control de la pantalla.
  expect(await recorrer(page, "button[type=submit]")).toEqual([
    "input[supplier_vat_id]",
    "input[invoice_number]",
    "input[invoice_date]",
    "input[due_date]",
    "input[currency]",
    "input[net_amount]",
    "input[vat_rate]",
    "input[vat_amount]",
    "input[total_amount]",
    "input[iban]",
    // La categoría contable de B11 va dentro del mismo formulario.
    "input[category]",
    // Una casilla por error, su motivo y los dos botones del formulario.
    "input[confirmed=total_amount]",
    "input[confirmed=iban_changed]",
    "select[approveReason]",
    "button[intent=save]",
    "button[intent=approve]",
    // Y el formulario de rechazo, con su motivo obligatorio.
    "select[reason]",
    "button[type=submit]",
  ]);
});

test("el ciclo corregir → confirmar → aprobar se completa solo con el teclado (REQ-B5-13)", async ({ page, request }) => {
  await page.goto(RUTA.detalle(DOC.corregir));
  await expect(page.getByRole("heading", { name: "factura-wartung.pdf" })).toBeVisible();

  // Corregir el total sin tocar el ratón.
  await page.locator('input[name="total_amount"]').focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("1081");

  // Tab hasta «Guardar correcciones» y Enter. De salida hay dos errores, así que hay
  // dos casillas de confirmación antes del motivo.
  // iban → categoría → confirmar total → confirmar iban → motivo → guardar
  for (let salto = 0; salto < 6; salto += 1) await page.keyboard.press("Tab");
  expect(await conFoco(page)).toBe("button[intent=save]");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Correcciones guardadas. Las reglas se han recalculado.");

  // Confirmar el error con la barra espaciadora y elegir el motivo.
  await page.locator('input[name="confirmed"]').focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${IBAN_CAMBIADO}`) })).toBeChecked();
  await page.keyboard.press("Tab");
  expect(await conFoco(page)).toBe("select[approveReason]");
  await page.keyboard.press("ArrowDown"); // primer motivo de la lista
  await expect(page.locator('select#approve-reason')).toHaveValue("cambio_cuenta_confirmado");

  // Tab dos veces hasta «Aprobar» y Enter.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await conFoco(page)).toBe("button[intent=approve]");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));
  const documentos = await filas(request, "documents");
  expect(documentos.find((doc) => doc.id === DOC.corregir)?.status).toBe("aprobado");
});

test("rechazar se opera con el teclado y el motivo se elige sin ratón (REQ-B5-05, REQ-B5-13)", async ({ page, request }) => {
  await page.goto(RUTA.detalle(DOC.duplicado));
  await expect(page.getByRole("heading", { name: "factura-repetida.pdf" })).toBeVisible();

  const motivo = page.locator('select[name="reason"]');
  await motivo.focus();
  await motivo.press("ArrowDown"); // de «Elige un motivo» a «Duplicado»
  await expect(motivo).toHaveValue("duplicado");
  await page.keyboard.press("Tab");
  expect(await conFoco(page)).toBe("button[type=submit]");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));
  const documentos = await filas(request, "documents");
  expect(documentos.find((doc) => doc.id === DOC.duplicado)?.status).toBe("rechazado");
});

test("un campo mal escrito se anuncia y se marca en el propio campo (REQ-B5-03, REQ-B5-13)", async ({ page }) => {
  await page.goto(RUTA.detalle(DOC.corregir));

  await page.getByLabel("Total", { exact: true }).fill("no es un importe");
  await page.getByRole("button", { name: "Guardar correcciones" }).click();

  // El mensaje va en un `role="alert"`: un lector de pantalla lo lee sin buscarlo.
  await expect(alerta(page)).toHaveText("Revisa estos campos: Total.");
  await expect(page.getByLabel("Total", { exact: true })).toHaveAttribute("aria-invalid", "true");
});

test("el detalle cabe a 1280 px con el PDF y los campos lado a lado (REQ-B5-13)", async ({ page }) => {
  await page.goto(RUTA.detalle(DOC.corregir));
  await expect(page.locator("iframe")).toBeVisible();

  const desborda = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(desborda).toBe(false);

  const marco = await page.locator("iframe").boundingBox();
  const campos = await page.locator('input[name="supplier_name"]').boundingBox();
  expect(marco).not.toBeNull();
  expect(campos).not.toBeNull();
  // A 1280 px el diseño es de dos columnas: los campos quedan a la derecha del PDF.
  expect((campos?.x ?? 0) > (marco?.x ?? 0) + (marco?.width ?? 0) - 1).toBe(true);
  expect((marco?.width ?? 0) > 400).toBe(true);
});
