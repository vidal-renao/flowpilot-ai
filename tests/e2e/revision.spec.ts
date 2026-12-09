// © 2026 VIDAL ECOSYSTEM
// E2E del ciclo de la spec 005: revisar → corregir → aprobar → rechazar → exportar.
// Contra la aplicación en modo producción y el doble de Supabase (`tests/e2e/stub/`).
import { expect, test, type Page } from "@playwright/test";
import { alerta, DOC, RUTA, entrar, filas, reiniciarDatos, WS } from "./apoyo.ts";

/** Mensaje exacto del catálogo para el cambio de IBAN (REQ-B5-02, S7). */
const IBAN_CAMBIADO =
  "El IBAN es distinto del de la última factura de este proveedor. Confírmalo con el proveedor antes de aprobar";

const TOTAL_NO_CUADRA = "El total no es neto más IVA";
const DUPLICADO = "Esta factura ya se recibió en este espacio";

/** Fila de la bandeja que lleva al documento dado: los nombres de proveedor se repiten a propósito. */
function filaDe(page: Page, documentId: string) {
  return page.getByRole("row").filter({ has: page.locator(`a[href="${RUTA.detalle(documentId)}"]`) });
}

test.beforeEach(async ({ page, request }) => {
  await reiniciarDatos(request);
  await entrar(page);
});

test.describe("Bandeja de revisión", () => {
  test("lista los pendientes con su resumen de reglas (REQ-B5-01)", async ({ page }) => {
    await page.goto(RUTA.bandeja);

    await expect(page.getByRole("heading", { name: "Revisión" })).toBeVisible();
    await expect(page.getByText("3 pendientes")).toBeVisible();

    // Columnas de la spec: proveedor, número, total, confianza y estado.
    for (const columna of ["Proveedor", "Número", "Total", "Confianza", "Categoría", "Estado"]) {
      await expect(page.getByRole("columnheader", { name: columna, exact: true })).toBeVisible();
    }

    // Un documento por estado: dos errores, un error y listo para aprobar.
    await expect(filaDe(page, DOC.corregir)).toContainText("2 errores");
    // El importe en pantalla va en el idioma del espacio (es); el del CSV, con punto (D6).
    await expect(filaDe(page, DOC.corregir)).toContainText("CHF 1080,00");
    await expect(filaDe(page, DOC.corregir)).toContainText("60 %");
    await expect(filaDe(page, DOC.duplicado)).toContainText("1 error");
    await expect(filaDe(page, DOC.listo)).toContainText("Listo para aprobar");
    await expect(filaDe(page, DOC.listo)).toContainText("Bergbahn Service GmbH");

    // El documento que aún no se ha extraído no está en revisión y no aparece.
    await expect(page.locator(`a[href="${RUTA.detalle(DOC.fallido)}"]`)).toHaveCount(0);
  });

  test("no hay scroll horizontal a 1280 px (REQ-B5-13)", async ({ page }) => {
    await page.goto(RUTA.bandeja);
    await expect(page.getByRole("heading", { name: "Revisión" })).toBeVisible();
    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(desborda).toBe(false);
  });
});

test.describe("Detalle del documento", () => {
  test("muestra el PDF incrustado, los campos y cada regla que no está en ok (REQ-B5-02)", async ({ page }) => {
    await page.goto(RUTA.bandeja);
    await filaDe(page, DOC.corregir).getByRole("link").click();

    await expect(page.getByRole("heading", { name: "factura-wartung.pdf" })).toBeVisible();

    // El visor incrustado apunta a la ruta propia de la aplicación (ADR-0011 §9).
    const marco = page.locator("iframe");
    await expect(marco).toHaveAttribute("src", `/api/documents/${DOC.corregir}/pdf?inline=1`);
    await expect(marco).toHaveAttribute("title", "PDF factura-wartung.pdf");

    // Y ese marco sirve un PDF de verdad, con las cabeceras del visor propio.
    const pdf = await page.request.get(`/api/documents/${DOC.corregir}/pdf?inline=1`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect(pdf.headers()["content-disposition"]).toBe("inline");
    expect((await pdf.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");

    // Campos de cabecera con los valores del borrador.
    await expect(page.getByLabel("Número de factura")).toHaveValue("2026-0042");
    await expect(page.getByLabel("Total", { exact: true })).toHaveValue("1080");
    await expect(page.getByLabel("IBAN", { exact: true })).toHaveValue("CH9300762011623852957");

    // Los campos dudosos (confianza < 0,8) van marcados.
    await expect(page.getByLabel(/^Proveedor/)).toHaveValue("Muster Lieferant AG");
    await expect(page.getByLabel(/^Proveedor.*dudoso/)).toBeVisible();
    await expect(page.getByLabel(/^Neto.*dudoso/)).toBeVisible();

    // Reglas en lenguaje claro: los dos errores y el aviso de confianza.
    const reglas = page.getByRole("list", { name: "Resultado de las reglas" });
    await expect(reglas).toContainText(TOTAL_NO_CUADRA);
    await expect(reglas).toContainText(IBAN_CAMBIADO);
    await expect(reglas).toContainText("La IA no está segura de algún campo");

    // La categoría contable (B11) vive en el mismo formulario, vacía y con su aviso.
    await expect(page.getByLabel("Categoría contable")).toHaveValue("");
    await expect(page.getByText("Decides tú: solo se guarda lo que escribas aquí.")).toBeVisible();
    // Sin propuestas (este documento no tiene histórico) el bloque no aparece.
    await expect(page.getByRole("list", { name: "Propuestas" })).toHaveCount(0);
  });

  test("las propuestas de categoría rellenan el campo pero no guardan nada (B11)", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.listo));

    const propuestas = page.getByRole("list", { name: "Propuestas" });
    await expect(propuestas.getByRole("button")).toHaveCount(2);
    await expect(propuestas).toContainText("ya usada en facturas anteriores de este proveedor");
    await expect(propuestas).toContainText("facturas parecidas · 87 % de parecido");

    await propuestas.getByRole("button", { name: /Unterhalt Liegenschaft/ }).click();
    await expect(page.getByLabel("Categoría contable")).toHaveValue("Unterhalt Liegenschaft");

    // Pulsar una propuesta no es guardar: la persona decide (constitución §4.1).
    const documentos = await filas(request, "documents");
    expect(documentos.find((doc) => doc.id === DOC.listo)?.category).toBeNull();
  });

  test("avisa de los datos simulados solo cuando lo son (REQ-B5-02)", async ({ page }) => {
    // El borrador de estos documentos lo escribe el proveedor `local`, que sí lee el PDF.
    await page.goto(RUTA.detalle(DOC.listo));
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(page.getByText("Todas las reglas están bien. Listo para aprobar.")).toBeVisible();
  });
});

test.describe("Corregir, aprobar y rechazar", () => {
  test("corregir un campo recalcula las reglas en el servidor (REQ-B5-03)", async ({ page }) => {
    await page.goto(RUTA.detalle(DOC.corregir));

    await page.getByLabel("Total", { exact: true }).fill("1081");
    await page.getByRole("button", { name: "Guardar correcciones" }).click();

    await expect(page.getByRole("status")).toHaveText("Correcciones guardadas. Las reglas se han recalculado.");

    // El error del total desaparece porque lo recalcula el servidor; el del IBAN no, porque
    // viene del contexto (última factura del proveedor) y no de los datos corregidos.
    const reglas = page.getByRole("list", { name: "Resultado de las reglas" });
    await expect(reglas).not.toContainText(TOTAL_NO_CUADRA);
    await expect(reglas).toContainText(IBAN_CAMBIADO);

    // Sigue en revisión: guardar no aprueba.
    await page.goto(RUTA.bandeja);
    await expect(filaDe(page, DOC.corregir)).toContainText("1 error");
  });

  test("aprobar con un error sin confirmar lo rechaza el servidor (REQ-B5-04)", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.corregir));

    // La interfaz no bloquea el botón: la comprobación es del servidor, como pide la CA.
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();

    await expect(alerta(page)).toHaveText(
      "Hay errores sin confirmar. Marca cada uno y elige un motivo, o corrige los datos.",
    );
    await expect(page).toHaveURL(new RegExp(`${DOC.corregir}$`));

    const documentos = await filas(request, "documents");
    expect(documentos.find((doc) => doc.id === DOC.corregir)?.status).toBe("revision");
  });

  test("confirmando el error con un motivo se aprueba (REQ-B5-04, REQ-B5-06)", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.corregir));

    await page.getByLabel("Total", { exact: true }).fill("1081");
    await page.getByRole("button", { name: "Guardar correcciones" }).click();
    await expect(page.getByRole("status")).toBeVisible();

    await page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${IBAN_CAMBIADO}`) }).check();
    await page.getByLabel("Motivo", { exact: true }).selectOption("cambio_cuenta_confirmado");
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();

    // Tras aprobar se vuelve a la bandeja y el documento ya no está pendiente.
    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));
    await expect(page.getByText("2 pendientes")).toBeVisible();
    await expect(page.locator(`a[href="${RUTA.detalle(DOC.corregir)}"]`)).toHaveCount(0);

    const documentos = await filas(request, "documents");
    const documento = documentos.find((doc) => doc.id === DOC.corregir);
    expect(documento?.status).toBe("aprobado");
    expect(documento?.reviewed_at).not.toBeNull();

    // REQ-B5-06: queda quién, cuándo, qué campos y qué reglas confirmó.
    const registro = await filas(request, "audit_log");
    const aprobado = registro.find((fila) => fila.action === "document.approved");
    expect(aprobado?.target_id).toBe(DOC.corregir);
    expect(JSON.stringify(aprobado?.details)).toContain("iban_changed");
    expect(JSON.stringify(aprobado?.details)).toContain("cambio_cuenta_confirmado");
    expect(registro.some((fila) => fila.action === "document.corrected")).toBe(true);
    // ... y nunca los valores del documento.
    const todo = JSON.stringify(registro);
    expect(todo).not.toContain("1081");
    expect(todo).not.toContain("CH9300762011623852957");
  });

  test("tras un error no se pierde nada de lo escrito", async ({ page }) => {
    await page.goto(RUTA.detalle(DOC.corregir));
    const total = page.getByLabel("Total", { exact: true });
    const numero = page.getByLabel("Número de factura");
    const casilla = page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${IBAN_CAMBIADO}`) });
    const motivo = page.getByLabel("Motivo", { exact: true });

    await total.fill("1090");
    await numero.fill("2026-0099");
    await casilla.check();
    await motivo.selectOption("otro");
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();

    await expect(alerta(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Aprobar", exact: true })).toBeEnabled();
    await expect(total).toHaveValue("1090");
    await expect(numero).toHaveValue("2026-0099");
    await expect(casilla).toBeChecked();
    await expect(motivo).toHaveValue("otro");
  });

  test("al guardar, el formulario muestra lo que quedó guardado", async ({ page }) => {
    await page.goto(RUTA.detalle(DOC.corregir));
    const total = page.getByLabel("Total", { exact: true });

    await total.fill("1081.00");
    await page.getByRole("button", { name: "Guardar correcciones" }).click();

    await expect(page.getByRole("status")).toBeVisible();
    await expect(total).toHaveValue("1081");
  });

  test("un error confirmado y corregido a la vez no queda como confirmado", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.corregir));
    await page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${TOTAL_NO_CUADRA}`) }).check();
    await page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${IBAN_CAMBIADO}`) }).check();
    await page.getByLabel("Total", { exact: true }).fill("1081");
    await page.getByLabel("Motivo", { exact: true }).selectOption("cambio_cuenta_confirmado");
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));
    const aprobado = (await filas(request, "audit_log")).find((fila) => fila.action === "document.approved");
    expect(aprobado?.details).toEqual({ confirmed: ["iban_changed"], reason: "cambio_cuenta_confirmado" });
  });

  test("un error creado al corregir tiene su casilla sin tener que guardar antes", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.listo));
    const total = page.getByLabel("Total", { exact: true });
    await expect(page.getByRole("checkbox")).toHaveCount(0);

    await total.fill("1");
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();

    const casilla = page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${TOTAL_NO_CUADRA}`) });
    await expect(casilla).toBeVisible();
    await expect(total).toHaveValue("1");

    await casilla.check();
    await page.getByLabel("Motivo", { exact: true }).selectOption("diferencia_aceptada");
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));
    const aprobado = (await filas(request, "audit_log")).find((fila) => fila.action === "document.approved");
    expect(aprobado?.details).toEqual({ confirmed: ["total_amount"], reason: "diferencia_aceptada" });
  });

  test("rechazar exige un motivo de la lista fija (REQ-B5-05)", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.duplicado));
    await expect(page.getByRole("list", { name: "Resultado de las reglas" })).toContainText(DUPLICADO);

    const motivo = page.getByLabel("Motivo de rechazo");
    await expect(motivo).toHaveValue("");
    // Los cinco motivos de `REJECT_REASONS`, ni uno más.
    await expect(motivo.getByRole("option")).toHaveText([
      "Elige un motivo",
      "Duplicado",
      "Datos incorrectos",
      "No es una factura",
      "Sospecha de fraude",
      "Otro",
    ]);

    await motivo.selectOption({ label: "Duplicado" });
    await page.getByRole("button", { name: "Rechazar" }).click();

    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));
    await expect(page.getByText("2 pendientes")).toBeVisible();

    const documentos = await filas(request, "documents");
    expect(documentos.find((doc) => doc.id === DOC.duplicado)?.status).toBe("rechazado");
    const registro = await filas(request, "audit_log");
    expect(JSON.stringify(registro.find((fila) => fila.action === "document.rejected")?.details)).toContain("duplicado");
  });

  test("el documento ya decidido no se puede volver a revisar (REQ-B5-07)", async ({ page }) => {
    await page.goto(RUTA.detalle(DOC.duplicado));
    await page.getByLabel("Motivo de rechazo").selectOption({ label: "Duplicado" });
    await page.getByRole("button", { name: "Rechazar" }).click();
    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));

    // Quien tuviera la pantalla abierta ya no puede decidir: la versión y el estado han cambiado.
    await page.goto(RUTA.detalle(DOC.duplicado));
    await expect(page.getByText("Este documento ya no está en revisión.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Aprobar", exact: true })).toHaveCount(0);
  });
});

test.describe("Exportación", () => {
  test("el CSV lleva la cabecera, el separador y el punto decimal de ADR-0004 (REQ-B5-10)", async ({ page }) => {
    // Primero se aprueba el documento corregido: solo lo aprobado se exporta.
    await page.goto(RUTA.detalle(DOC.corregir));
    await page.getByLabel("Total", { exact: true }).fill("1081");
    // La categoría contable (B11) viaja en el mismo formulario y acaba en la última columna.
    await page.getByLabel("Categoría contable").fill("Unterhalt Server");
    await page.getByRole("button", { name: "Guardar correcciones" }).click();
    await expect(page.getByRole("status")).toBeVisible();
    await page.getByRole("checkbox", { name: new RegExp(`Confirmo: ${IBAN_CAMBIADO}`) }).check();
    await page.getByLabel("Motivo", { exact: true }).selectOption("cambio_cuenta_confirmado");
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));

    await page.goto(RUTA.panel);
    const descarga = page.waitForEvent("download");
    await page.getByRole("link", { name: "Descargar CSV" }).click();
    const archivo = await descarga;

    expect(archivo.suggestedFilename()).toMatch(/^flowpilot-alpenlogik-ag-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = (await (await archivo.createReadStream()).toArray()).map((trozo) => String(trozo)).join("");

    // UTF-8 con BOM, CRLF, separador `;` y cabecera exacta.
    expect(csv.startsWith("﻿")).toBe(true);
    const lineas = csv.replace("﻿", "").split("\r\n");
    expect(lineas[0]).toBe(
      "documento_id;archivo;proveedor;che;numero;fecha;vencimiento;moneda;neto;iva_tipo;iva;total;iban;aprobado_el;categoria",
    );
    expect(lineas).toHaveLength(3); // cabecera, un documento y el salto final

    // Punto decimal y dos decimales (D6), y los datos revisados por delante del borrador.
    const fila = lineas[1] ?? "";
    expect(fila.split(";")).toHaveLength(15);
    expect(fila).toContain(`${DOC.corregir};factura-wartung.pdf;Muster Lieferant AG;CHE-109.322.551 MWST;2026-0042`);
    expect(fila).toContain(";CHF;1000.00;8.1;81.00;1081.00;CH9300762011623852957;");
    expect(fila).not.toContain("1080");
    expect(fila).not.toContain("1’081");
    expect(fila).not.toContain("1081,00");
    expect(fila.endsWith(";Unterhalt Server")).toBe(true);
  });

  test("por defecto el CSV solo lleva lo no exportado y queda registrado (REQ-B5-11)", async ({ page, request }) => {
    await page.goto(RUTA.detalle(DOC.listo));
    await page.getByRole("button", { name: "Aprobar", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${RUTA.bandeja}$`));

    const primera = await page.request.get(RUTA.csv);
    expect(primera.status()).toBe(200);
    expect(primera.headers()["content-type"]).toBe("text/csv; charset=utf-8");
    expect(await primera.text()).toContain("486.45");

    // Segunda descarga sin `todos=1`: ya no queda nada por exportar.
    const segunda = await page.request.get(RUTA.csv);
    expect(segunda.status()).toBe(409);

    // Con `todos=1` vuelve a salir.
    const todos = await page.request.get(`${RUTA.csv}?todos=1`);
    expect(todos.status()).toBe(200);
    expect(await todos.text()).toContain("486.45");

    const documentos = await filas(request, "documents");
    expect(documentos.find((doc) => doc.id === DOC.listo)?.exported_at).not.toBeNull();
    const registro = await filas(request, "audit_log");
    const exportacion = registro.find((fila) => fila.action === "export.created");
    expect(exportacion?.target_type).toBe("export");
    expect(JSON.stringify(exportacion?.details)).toBe('{"count":1}');
  });
});

test.describe("Ejecuciones", () => {
  test("lista estado, intentos, pasos y error, y el propietario reintenta (REQ-B5-08, REQ-B5-09)", async ({ page, request }) => {
    await page.goto(RUTA.ejecuciones);
    await expect(page.getByRole("heading", { name: "Ejecuciones" })).toBeVisible();

    const fallida = page.getByRole("row").filter({ hasText: "factura-escaneada.pdf" });
    await expect(fallida).toContainText("Fallido");
    await expect(fallida).toContainText("Falló la extracción");
    await expect(fallida).toContainText("#1 extract · extract_failed");
    await expect(page.getByRole("row").filter({ hasText: "factura-limpia.pdf" })).toContainText("Completado");

    await fallida.getByRole("button", { name: "Reintentar" }).click();
    await expect(fallida.getByRole("button", { name: "En cola" })).toBeDisabled();

    await page.reload();
    await expect(page.getByRole("row").filter({ hasText: "factura-escaneada.pdf" }).first()).toContainText("En cola");

    const registro = await filas(request, "audit_log");
    expect(registro.some((fila) => fila.action === "execution.retried")).toBe(true);
  });
});

test.describe("Aislamiento", () => {
  test("el navegador nunca habla con Supabase (justifica el doble en el servidor)", async ({ page }) => {
    const aSupabase: string[] = [];
    // Si algún día las pantallas pasaran a leer desde el cliente, este test lo cazaría
    // y habría que replantear la estrategia de T7.
    await page.route("**/rest/v1/**", (route) => {
      aSupabase.push(route.request().url());
      return route.continue();
    });
    await page.route("**/auth/v1/**", (route) => {
      aSupabase.push(route.request().url());
      return route.continue();
    });
    await page.route("**/storage/v1/**", (route) => {
      aSupabase.push(route.request().url());
      return route.continue();
    });

    const fuera: string[] = [];
    page.on("request", (peticion) => {
      if (!peticion.url().startsWith("http://127.0.0.1:")) fuera.push(peticion.url());
    });

    await page.goto(RUTA.bandeja);
    await expect(page.getByRole("heading", { name: "Revisión" })).toBeVisible();
    await page.goto(RUTA.detalle(DOC.corregir));
    await expect(page.locator("iframe")).toBeVisible();
    await page.goto(RUTA.panel);
    await expect(page.getByRole("heading", { name: "Alpenlogik AG" })).toBeVisible();

    expect(aSupabase).toEqual([]);
    expect(fuera).toEqual([]);
    expect(page.url()).toContain(WS);
  });
});
