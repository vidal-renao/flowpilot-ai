# Spec 011 · QR-factura suiza: leer y cruzar

- **Estado:** Borrador revisado tras QA, pendiente de aprobación de Vidal. Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-12-18 (revisión tras `qa-especificacion.md`, misma fecha).
- **Viene de:** Hoja de ruta Fase A (S011). Spec 004 (reglas, `iban_qr`, REQ-B4-06), spec 005 (revisión, REQ-B5-03/04), spec 006 (fallo técnico ≠ sin datos), ADR-0005, ADR-0010, ADR-0012, ADR-0014; constitución §4.1, §4.2, §5.
- **Estudio técnico:** [`estudio-tecnico.md`](./estudio-tecnico.md). **QA independiente:** [`qa-especificacion.md`](./qa-especificacion.md) (veredicto «Apto con cambios»; cierre de hallazgos en §12).
- **Etiquetas:** Verified · Implemented · Proposed · Pending · Unknown.

## 1. Objetivo
Leer el Swiss QR Code de la QR-factura del PDF (IBAN o QR-IBAN, referencia QRR/SCOR/NON, importe, moneda y acreedor) y cruzarlo con los campos extraídos del texto. Cualquier discrepancia, y cualquier QR que no se pudo comprobar, va a revisión humana con un motivo claro; el sistema **nunca corrige solo** (constitución §4.1 y §4.2). «Sin QR» solo se afirma cuando el PDF se procesó entero y no había ninguno.

## 2. Estudio técnico (resumen; detalle en `estudio-tecnico.md`)

| Opción | Coste 0 | nDSG | Vercel Hobby | Mantenimiento | Veredicto |
|---|---|---|---|---|---|
| A1 · Servidor, imágenes embebidas, `pdfjs-dist` + `jsqr`, sin canvas | Sí | Sí | **Sí** en teoría (+0,4 MB, 74 ms); Unknown medido en Vercel | Bajo | **Recomendada** |
| A2 · Rasterizar con `@napi-rs/canvas` (ya en `package-lock.json` como opcional de `pdfjs-dist`, v1.1.1) | Sí | Sí | Unknown: 35 MB nativos, mismo runtime que dio problemas con pdf.js | Medio | Opción de D4 |
| A3 · Pintar rectángulos vectoriales a mano (JS puro) | Sí | Sí | Sí en teoría | Medio-alto | Opción de D4 |
| A4 · Rasterizador WASM `@hyzyla/pdfium` (MIT, 14 MB desempaquetado; `mupdf` descartado por AGPL-3.0) | Sí | Sí | Unknown (WASM, sin binario nativo) | Medio | Opción de D4; no medida |
| C · Decodificar en el worker (PC de Vidal) | Sí | Sí | Fuera de Vercel | Alto (ADR-0008 §1) | Plan B, otra spec |
| D · Navegador al subir | Sí | Sí | Sí | Bajo | **Descartada** (webhook/email no pasan por navegador; dato declarado por el cliente) |
| E · Solo texto impreso | Sí | Sí | Sí | Bajo | Complemento, no cumple el objetivo |

- **Verified (spike y repetición independiente de QA):** jsQR decodifica el payload sintético desde PNG y desde un PDF con imagen embebida sin canvas, en 74 ms (spike) y 24–95 ms (QA), con UTF-8/ECI y cruz aproximada. Un QR vectorial no produce imagen en pdf.js.
- **Verified (QA, `bomb.mjs`):** un PDF de 420 KB con una imagen de 12000×12000 consumió 10,2 s y 1,9 GB; con `getDocument({ maxImageSize })` no se decodifica (69 ms, 169 MB). Los límites de §5.1 se diseñan sobre esa medición.
- **Verified (esta revisión):** `isEvalSupported` tiene 0 coincidencias en `pdfjs-dist@6.5.438` (`grep -c`); `enableScripting` y `maxImageSize` sí existen; el operador `paintImageXObject` trae `[id, ancho, alto]` (`node args.mjs`: `["img_p0_1",300,300]`), lo que permite descartar imágenes por dimensiones **antes** de decodificarlas.
- **Unknown:** Vercel Hobby (tiempo, memoria, `maxDuration`, bundle), QR de generadores reales, JPEG/JBIG2, QR girados, cruz suiza oficial y todo lo normativo de la guía SIX (§4).
- **Recomendación:** A1, con límites forzables y con «no se pudo comprobar» como estado visible (nunca «sin QR»). Si T1 mide que el QR vectorial es habitual, se elige entre A3 y A4 antes que A2 (D4).

## 3. Alcance
| Entra | No entra |
|---|---|
| Lector de QR en el paso `extract`, independiente del proveedor de IA | OCR o lectura de imágenes sin QR (S013) |
| Parser estricto del payload Swiss QR v0200 con Zod | QR EPC/SEPA (`BCD`), códigos de barras, otros QR: se ignoran |
| 6 reglas nuevas (`qr_*`) y esquema de validación v2 | Aprobación automática (sigue D6 de la spec 004) |
| Guardar un resumen mínimo del QR junto al borrador | Pagar con el QR; pain.001 (S015) |
| Mostrar discrepancias en la revisión (DE/EN/ES) y «Usar valor del QR» | Detectar duplicados por referencia QR (seguimiento) |
| Fixtures sintéticos de QR-factura y evaluación | Documentos reales de clientes |

## 4. Formato del payload (Swiss QR Code)

> **Unknown — verificar contra SIX Implementation Guidelines QR-bill (v2.4, válida desde 2026-11-14 según búsqueda; v2.3 válida hasta nov. 2027).** `www.six-group.com` está bloqueado por el proxy de las sesiones de agentes (HTTP 403) y QA tampoco pudo leerlo (`paymentstandards.ch`, Wikipedia y `swissqrbill.org` igual). **Todo lo normativo sigue Unknown.** Fuente secundaria alcanzada por QA: el generador open source `swissqrbill` 4.4.4 (MIT), un implementador, no la norma; coincide con lo que sigue en orden de líneas, longitudes, LF, matriz IBAN/referencia y líneas finales omitibles. **La verificación contra la norma es la tarea T1:** Vidal debe aportar la guía (PDF `ig-qr-bill-v2.4-en.pdf` o la versión vigente) o permitir `www.six-group.com` en la red de la sesión.

Texto UTF-8, un elemento por línea, separador `LF` o `CRLF` (un `CR` suelto no). Orden (Unknown salvo coincidencia con el implementador citado):

| Líneas | Elemento | Formato |
|---|---|---|
| 1 | `QRType` | `SPC` |
| 2 | `Version` | `0200` |
| 3 | `Coding` | `1` |
| 4 | `IBAN` | 21 caracteres, `CH` o `LI`; mod 97; QR-IBAN si IID 30000–31999 |
| 5–11 | Acreedor | Tipo `S` o `K`; nombre ≤ 70; calle ≤ 70; nº ≤ 16; CP ≤ 16; localidad ≤ 35; país 2 letras. Con `K`, las líneas 8–10 se usan de otra forma (línea 8 hasta 70, CP y localidad vacíos) |
| 12–18 | Acreedor final | Reservado: vacío |
| 19 | Importe | Opcional; punto y 2 decimales; límite de 12 caracteres |
| 20 | Moneda | `CHF` o `EUR` |
| 21–27 | Deudor final | Opcional |
| 28 | Tipo de referencia | `QRR`, `SCOR`, `NON` |
| 29 | Referencia | QRR: 27 dígitos, control mod 10 recursivo; SCOR: `RF`+2 dígitos+≤21 alfanuméricos, mod 97; NON: vacía |
| 30 | Información adicional | ≤ 140 |
| 31 | `Trailer` | `EPD` |
| 32–34 | Contabilidad y pagos alternativos | Opcionales; las líneas finales vacías pueden omitirse (implementador citado) |

**Límite total:** 997 es un límite en **bytes** UTF-8, no en caracteres (hallazgo 6 de QA; Unknown). El tope de seguridad propio es de 1.400 bytes (REQ-011-07).

## 5. Requisitos

### 5.1 Lector
**REQ-011-01.** WHEN `runExtraction` obtiene el borrador de un documento y el proveedor activo no es `simulated`, THE API SHALL leer los QR del PDF tras el proveedor, con módulos propios independientes de `AiProvider`, repartidos por los ámbitos de `AGENTS.md`: parser y reglas puras en `lib/validation/qr-bill/` (agente `validation`) y lector con pdf.js en `lib/server/qr-reader.ts` (agente `api`).
- CA: con proveedor `local`, `openai` o `anthropic` el resultado del lector es el mismo para el mismo PDF; con `simulated` el estado es `skipped`.
- CA: sin borrador (bloqueado por consentimiento) no se lee ningún QR (misma regla que REQ-B4-03).

**REQ-011-02.** THE lector SHALL decodificar imágenes embebidas del PDF con `pdfjs-dist` y `jsqr`, sin canvas ni binarios nativos (opción A1, sujeta a D4), cubriendo **los tres operadores** `paintImageXObject`, `paintInlineImageXObject` y `paintImageMaskXObject` y los `kind` de pdf.js 1 (1 bit empaquetado), 2 (RGB) y 3 (RGBA). *(Cierra QA-3.)*
- CA: un fixture por combinación (RGB, RGBA, gris 8 bit, gris 1 bit empaquetado, `ImageMask`, imagen en línea) decodifica un payload idéntico al original.
- CA: la conversión a RGBA usa `kind` y las dimensiones, nunca `data.length/(ancho·alto)`.
- CA: un formato no soportado nunca produce `absent`: produce `unreadable` con causa `unsupported_image` (REQ-011-41).
- CA: ninguna dependencia nueva de producción incluye binarios nativos.

**REQ-011-03.** THE lector SHALL imponer límites **antes** de decodificar, con mecanismos que existen y se pueden comprobar. *(Cierra QA-2.)*
1. PDF de más de 10 MB → no se abre; `unreadable/limit`.
2. `getDocument({ maxImageSize: 4_000_000, … })` (opción Verified en 6.5.438): pdf.js no decodifica imágenes de más de 4 Mpx (Proposed; un QR de 46 mm a 1.200 ppp son unos 2.200 px por lado, esto es ≈ 4,8 Mpx: la cifra se afina en T1).
3. Antes de pedir los píxeles de una imagen, se miran su ancho y alto en los argumentos del operador (`[id, ancho, alto]`, Verified): una imagen casi cuadrada (relación 0,8–1,25) y de ≥ 100 px que supere el tope cuenta como candidata omitida (causa `limit`); una imagen de menos de 100 px de lado o claramente no cuadrada (logos y banners) no es candidata y no cuenta.
4. Máximo 20 páginas, 40 imágenes decodificadas y 12 Mpx en total por documento; superados, se detiene y devuelve `unreadable/limit`.
5. Presupuesto de 3 s medido **entre** imágenes (jsQR es síncrono; lo acota el tope de píxeles, ≈ 0,05 s/Mpx según la medición de QA, Proposed).
- CA: el PDF de 12000×12000 px (420 KB) y el de 4000×4000 (47 KB) devuelven `unreadable/limit` en < 1 s, sin superar un pico de 300 MB (cifra Proposed; se fija en T1) y sin 500.
- CA: ambos PDFs están en los fixtures de §6.1.

**REQ-011-04.** IF el lector lanza una excepción, THEN THE API SHALL atraparla dentro del lector, registrar solo el código `qr_reader_error` y devolver `unreadable` con causa `reader_error`; la extracción SHALL continuar.
- CA: un fallo del lector no cambia el resultado de `runExtraction` ni reintenta la cola.
- CA: nunca se confunde con `absent`.

### 5.2 Parser y validación estricta
**REQ-011-05.** THE parser SHALL aceptar solo un texto que empiece por `SPC`, línea 2 `0200` y línea 3 `1`; separadores `CRLF` o `LF`.
- CA: `SPC\r\n0100…`, `spc…` y cabeceras con espacios se rechazan con causas distintas (`version`, `header`).

**REQ-011-06.** THE parser SHALL ser **estricto** en IBAN, importe, moneda, tipo de referencia, referencia, cabecera y `Trailer`, y **tolerante** en texto libre (nombre, calle, localidad, información adicional): ahí solo rechaza controles C0/C1 (salvo el separador), marcadores bidireccionales U+202A–202E y U+2066–2069, y espacios de ancho cero. *(Cierra QA-6, parte charset.)*
- CA: un acreedor «Müller–Meier» o con `’` o `€` se lee y se cruza (el generador de referencia no filtra caracteres); uno con U+202E o `\u0000` da `invalid/charset`.
- Unknown: el juego exacto de caracteres de la norma; T1 decide si se endurece (y con él un test).

**REQ-011-07.** THE parser SHALL rechazar un payload de más de 1.400 **bytes** UTF-8 o de más de 40 líneas antes de analizarlo.
- CA: un QR de 4.000 caracteres da `invalid/size` sin recorrer su contenido; uno de 990 bytes con tildes se acepta.

**REQ-011-08.** THE parser SHALL validar con Zod (`z.strictObject`) y límites por campo, con esquemas separados para tipo de dirección `S` y `K`, y producir un objeto tipado o un código de causa de lista fija; nunca un mensaje con el contenido.
- CA: acreedor final no vacío, `Trailer` ≠ `EPD`, tipo de dirección fuera de `S`/`K`, país inválido o `Amt` con 3 decimales → `invalid` con su causa.
- CA: según D9, `K` se lee con su esquema o se rechaza con `invalid/address_type`; en ambos casos hay test.

**REQ-011-09.** THE parser SHALL validar el IBAN con `isValidIban` y exigir `CH` o `LI` de 21 caracteres.
- CA: dígito de control erróneo → `invalid/iban`.

**REQ-011-10.** THE parser SHALL normalizar el importe solo si cumple `^\d{1,9}\.\d{2}$`; un importe vacío significa «abierto»; la moneda SHALL ser `CHF` o `EUR`.
- CA: `1'081.00`, `1081,00` y `-5.00` → `invalid/amount`.
- Pendiente de T1 (Unknown): `0.00`. Queda fuera de los tests TDD hasta que T1 lo decida. *(Cierra QA-12.)*

**REQ-011-11.** THE parser SHALL validar la referencia según su tipo: QRR (27 dígitos y control módulo 10 recursivo), SCOR (`RF`, mod 97, ≤ 25 caracteres), NON (vacía).
- CA: `210000000003139471430009017` y `RF18539007547034` son válidas (Verified, spike S7); cambiar un dígito las invalida.

**REQ-011-12.** THE parser SHALL ignorar sin guardar los datos del deudor, la información adicional, la de contabilidad y los pagos alternativos.
- CA: el objeto devuelto y lo persistido no contienen esos campos (constitución §5.1).

### 5.3 Estados del lector
Estados: `skipped`, `absent`, `read`, `invalid`, `unreadable`, `multiple`. Causas: `skipped` → `simulated`; `invalid` → `header`, `version`, `charset`, `size`, `structure`, `iban`, `amount`, `currency`, `reference`, `address_type`; `unreadable` → `limit`, `unsupported_image`, `vector_suspected`, `not_decoded`, `reader_error`, `stored_invalid`.

**REQ-011-13.** THE lector SHALL devolver `absent` **solo si** el PDF se procesó entero (todas las páginas, todas las imágenes candidatas dentro de límites, ningún trazado vectorial sospechoso, ninguna imagen omitida o no soportada) y no se encontró ningún QR `SPC`. *(Cierra QA-1, QA-5d.)*
- CA: las 10 facturas actuales de `tests/eval/` (sin QR) dan `absent` y el mismo `auto_approvable` y las mismas 11 reglas anteriores.
- CA: cualquier candidato omitido, página no leída o límite alcanzado da `unreadable`, **con o sin** encabezados de pago en el texto.
- Razón: «sin QR» es una afirmación; si no se miró todo, solo se puede decir «no se pudo comprobar».

**REQ-011-14.** IF el texto del PDF contiene a la vez un encabezado de sección de pago y uno de recibo de la QR-factura («Zahlteil/Empfangsschein», «Section paiement/Récépissé», «Sezione pagamento/Ricevuta», «Payment part/Receipt») y no se decodificó ningún QR `SPC`, THEN el estado SHALL ser `unreadable` (causa `not_decoded` si no hay otra más específica). El texto lo obtiene el propio lector con `getTextContent` en la misma apertura del PDF y bajo el mismo presupuesto de REQ-011-03 (QA-8). *(Cierra QA-8.)*
- CA: un PDF escaneado sin capa de texto no activa esta señal y, si no tiene candidatos, queda `absent` (límite conocido, sin OCR, spec 006).
- CA: el texto leído no se registra ni se guarda.

**REQ-011-15.** WHEN se encuentran dos o más candidatos `SPC` con payloads distintos —válidos o no—, THE lector SHALL devolver `multiple`, no elegir ninguno y `qr_payload` SHALL ser `fail` (D7). *(Cierra QA-5c.)*
- CA: un `SPC` válido más otro inválido → `multiple`. Idénticos (mismo QR en varias páginas) → se tratan como uno.

**REQ-011-16.** WHEN se decodifica un QR que no empieza por `SPC`, THE lector SHALL ignorarlo sin guardarlo ni registrarlo; no cuenta como candidato omitido.
- CA: PDF con un QR de URL y nada más (sin encabezados de pago) → `absent`. Con encabezados de pago y sin `SPC` → `unreadable/not_decoded` (REQ-011-14 manda; resuelve QA-5d).

**REQ-011-17.** IF un QR empieza por `SPC` pero incumple REQ-011-05 a REQ-011-11, THEN el estado SHALL ser `invalid` con una causa de la lista; el payload crudo no se guarda, no se registra y no se muestra.

**REQ-011-18.** IF un campo de texto válido contiene HTML, comillas, `javascript:` o fórmulas (`=HYPERLINK(...)`), THEN THE sistema SHALL tratarlo como texto: escapado en pantalla y neutralizado en cualquier exportación (REQ-B5-10); el parser nunca construye SQL ni HTML con él.

**REQ-011-41.** THE precedencia entre estados SHALL ser `multiple` > `invalid` > `unreadable` > `read` > `absent`; `skipped` se decide antes de leer. *(Cierra QA-5.)*
- CA: un `read` más una imagen candidata omitida por límite → `unreadable/limit` (no se confía en un QR cuando otro posible quedó sin leer).
- CA: test de tabla con todas las combinaciones de dos candidatos.

**REQ-011-42.** THE esquema Zod de `qr_bill` SHALL ser una unión discriminada por `status`, `z.strictObject`, con versión de lector:
- Todos: `{ v: 1, status, reader: "qr-bill-1" }`.
- `read`: `data` = `{ iban, ref_type, reference | null, amount | null, currency, creditor_name (≤ 70), creditor_country }`.
- `invalid` / `unreadable` / `skipped`: `cause` de la lista de §5.3. `absent`: sin `data` ni `cause`.
- CA: lo que no cumple el esquema no se guarda; el valor leído de la base se vuelve a validar al usar (REQ-011-26). *(Cierra QA-5f.)*

### 5.4 Reglas de validación nuevas
Seis reglas añadidas a `RULE_CODES`. Todas devuelven código, estado y **campo**, nunca valores (REQ-B4-06).

| Código | Qué comprueba | `ok` | `warn` | `fail` |
|---|---|---|---|---|
| `qr_payload` | Estado del lector | `absent`, `read`, `skipped` | `invalid`, `unreadable` (también `qr_bill` guardado que no cumple su esquema, causa `stored_invalid`) | `multiple` |
| `qr_iban_match` | IBAN del QR vs `iban` | Iguales (sin espacios, mayúsculas) | `iban` es null | Distintos |
| `qr_amount_match` | Importe del QR vs `total_amount` | Iguales al céntimo, o importe abierto | `total_amount` es null | Distintos |
| `qr_currency_match` | Moneda del QR vs `currency` | Iguales | `currency` es null | Distintas |
| `qr_reference` | Referencia válida y coherente con el tipo de IBAN | Válida | — | Control erróneo, o QR-IBAN sin `QRR`, o IBAN normal con `QRR` |
| `qr_creditor_match` | Nombre del acreedor vs `supplier_name` | Se contienen tras normalizar | `supplier_name` es null o no se parecen | — |

**REQ-011-43.** THE tabla estado × regla SHALL ser: las cinco reglas de cruce (`qr_iban_match` … `qr_creditor_match`) se calculan **solo** cuando el estado es `read`; en `skipped`, `absent`, `invalid`, `unreadable` y `multiple` valen `ok` y es `qr_payload` quien avisa o falla. *(Cierra QA-5b.)*
- CA: test de tabla estado × regla completo (6 estados × 6 reglas).

**REQ-011-19.** THE validación SHALL añadir las seis reglas con `RULE_CODES` ampliado y `VALIDATION_SCHEMA_VERSION = 2`; el esquema Zod SHALL aceptar resultados v1 (11 reglas) y v2 (17 reglas).
- CA: los documentos guardados con v1 se siguen leyendo; `revision/page.tsx:40` y `[docId]/page.tsx:75` (`validationResult.safeParse`) siguen mostrando v1 y v2 (test de pantalla con ambas, R10).
- CA: `tests/rls/*` y `tests/unit/validation-step.test.ts` (fijan `schema_version: 1`) siguen en verde.

**REQ-011-20.** `qr_iban_match` compara tras normalizar y marca `iban`.
- CA: texto `CH58 0079 1123 0008 8901 2` y QR `CH5800791123000889012` → `ok`; distinto → `fail` en `iban`.

**REQ-011-21.** `qr_amount_match` exige igualdad al céntimo (sin la tolerancia de 0,05 de spec 004 D1) y marca `total_amount`.
- CA: QR `1081.00` y total `1081.05` → `fail`. Una factura con pago parcial dará `fail` y se confirma con motivo (REQ-B5-04; R6).

**REQ-011-22.** `qr_currency_match` marca `currency`.

**REQ-011-23.** `qr_reference` aplica: QR-IBAN (IID 30000–31999, `isQrIban`) exige `QRR`; un IBAN normal no admite `QRR`.
- CA: QR-IBAN con `NON` → `fail`; IBAN normal con `QRR` → `fail`. Matriz Unknown contra la norma (confirmada por el implementador citado, no por SIX).

**REQ-011-24.** `qr_creditor_match` normaliza (minúsculas, sin tildes, **transliteración alemana ä→ae, ö→oe, ü→ue**, sin signos, sin formas jurídicas AG, GmbH, SA, Sàrl, Sagl) y acepta que uno contenga al otro o que compartan la mitad de sus palabras (Proposed). *(Cierra QA-11.)*
- CA: `Müller AG` y `Mueller AG` coinciden; `Muster AG` y `Otra Firma GmbH` → `warn`. Nunca `fail`.

**REQ-011-25.** THE resultado de validación SHALL contener solo código, estado y campo, nunca valores del QR.
- CA: test que serializa el resultado y comprueba que no contiene cadena alguna del payload.

**REQ-011-26.** WHEN una persona corrige campos (REQ-B5-03) o se recalcula la validación por cualquier causa, THE app SHALL leer `qr_bill` **siempre** de `documents.extracted`, nunca de `reviewed ?? extracted`, porque `reviewed` pasa por `invoiceExtraction.parse` y pierde las claves meta (`lib/review/corrections.ts:62-103`). *(Cierra QA-4.)*
- CA: con `reviewed` ya existente, corregir `total_amount` y recalcular mantiene el `fail` de `qr_iban_match`.
- CA: `qr_bill` ausente en `extracted` se trata como `absent` (documentos anteriores a esta spec); presente pero inválido según su esquema → `qr_payload` en `warn` (`stored_invalid`), nunca `ok`.

**REQ-011-27.** `iban_changed` y `duplicate` no leen el QR; `iban_qr` no cambia salvo D6.
- CA: la tabla de la spec 004 pasa sin cambios con `absent`.
- Interacción: IBAN impreso = último IBAN del proveedor y QR distinto → `iban_changed` `ok`, `qr_iban_match` `fail`.

**REQ-011-28.** WHERE D6 = «sí», IF el estado es `read`, `qr_iban_match` es `ok`, el IBAN es QR-IBAN y la referencia es `QRR` válida, THEN `iban_qr` SHALL ser `ok`. *(Cierra QA-9.)*
- CA: con D6 = «no», `iban_qr` sigue en `warn`. Aprobar D6 exige una enmienda de ADR-0010 (decisión 4) además de esta spec (tarea T9).

**REQ-011-29.** THE sistema SHALL NOT escribir ni cambiar ningún campo extraído a partir del QR. La acción «Usar valor del QR» SHALL ser una Server Action que **lee el valor en el servidor** de `extracted.qr_bill` (nunca lo recibe del cliente) y lo aplica por el flujo de corrección de REQ-B5-03, con confianza 1 y la auditoría de siempre. *(Cierra QA-10.)*
- CA: tras leer un QR, `extracted.iban`, `total_amount`, `currency` y `supplier_name` son idénticos a los del proveedor.
- CA: un rol sin permiso de corregir recibe 403 y no cambia nada; un cliente que envía otro valor es ignorado (el servidor usa el suyo).
- CA: queda en `audit_log` el nombre del campo, nunca el valor.

### 5.5 Almacenamiento
**REQ-011-30.** THE sistema SHALL guardar el resumen del QR (esquema de REQ-011-42) en la clave meta `qr_bill` de `documents.extracted`, sin migración (D2).
- CA: `save_extraction` solo exige un objeto jsonb en sus dos sobrecargas; la vigente es la de 6 parámetros (`20261120180000_extraction_diagnostic.sql:30`; la de 5 parámetros, `20261106200802_ai_extraction.sql:72`, sigue existiendo). *(Cierra QA-14.)*
- CA: `lib/server/validation.ts:23` y `lib/review/corrections.ts:45` añaden `qr_bill` a `META_KEYS` (copia duplicada, Implemented) con un test de sincronía.
- CA: `invoiceExtraction` (`strictObject`) no cambia.

**REQ-011-31.** THE resumen SHALL seguir la retención del documento: la purga que pone `extracted = null` (`20261112120000_retention_purge.sql:146`) lo borra. La referencia no se copia a `supplier_last_iban`, `audit_log` ni logs, y ADR-0005 añade una línea que lo documenta (T9). *(Cierra QA-15.)*
- CA: test de purga ampliado: tras purgar, `extracted` es null y no queda rastro.
- CA: ningún `console.*` del lector contiene payload, IBAN, importe, referencia, nombre ni texto del PDF; solo `{ executionId, code }`.
- Nota nDSG: el nombre del acreedor puede ser una persona física (autónomo); mismo régimen que `supplier_name` hoy.

**REQ-011-32.** THE acceso al resumen SHALL heredar la RLS forzada de `documents`.
- CA: test RLS (permitir y denegar) que lee `extracted->qr_bill` con un miembro y con un usuario de otro espacio.

### 5.6 Interfaz de revisión
**REQ-011-33.** WHEN alguien abre un documento con alguna regla `qr_*` distinta de `ok`, THE app SHALL mostrar junto a la regla el valor del campo y el valor del QR (solo en pantalla, bajo RLS), el motivo en lenguaje claro y, si el campo es editable, «Usar valor del QR».
- CA: textos en DE, EN y ES (`messages/*.json`), exigidos por el test de mensajes.
- Textos propuestos (ES): `qr_iban_match.fail`: «El IBAN del texto no coincide con el del código QR de pago. Confírmalo con el proveedor antes de aprobar.»; `qr_amount_match.fail`: «El importe del código QR no coincide con el total de la factura.»; `qr_currency_match.fail`: «La moneda del código QR no coincide con la de la factura.»; `qr_reference.fail`: «La referencia de pago del código QR no es válida o no corresponde al tipo de IBAN.»; `qr_creditor_match.warn`: «El nombre del acreedor del código QR no se parece al del proveedor.»; `qr_payload.warn`: «No se pudo comprobar el código QR de pago de esta factura. Compara el IBAN y el importe con el PDF.»; `qr_payload.fail`: «La factura contiene varios códigos QR de pago distintos. No se ha elegido ninguno.» DE/EN los redacta `ui` y los revisa una persona de habla alemana antes de la demo (como PR #53).

**REQ-011-34.** THE pantalla SHALL mostrar los valores del QR como texto escapado por React, sin `dangerouslySetInnerHTML`, truncados a la longitud máxima del campo.

**REQ-011-35.** THE pantalla SHALL ser usable con teclado y lector de pantalla: estado de cada regla con texto (no solo color), «Usar valor del QR» como botón con nombre accesible que incluye el campo, contraste AA (`tests/unit/theme.test.ts`) y sin desplazamiento horizontal a 1280 px ni a 360 px.

### 5.7 Proveedores y entrada
**REQ-011-36.** THE proveedor `simulated` SHALL no producir cruces: estado `skipped/simulated`; el aviso «Datos simulados» sigue visible.
- CA: con `simulated`, `qr_bill.status = skipped` y las seis reglas `qr_*` son `ok`. *(QA-13.)*

**REQ-011-37.** THE proveedor `local` SHALL seguir sin OCR ni lectura de texto desde imágenes; el lector es un módulo aparte.
- CA: `extractFromLines` y `pdfTextLines` no cambian (los tests actuales de `local` pasan sin modificar). *(QA-13.)*

**REQ-011-38.** WHERE el proveedor es externo, THE lector SHALL seguir en servidor propio sin enviar el PDF ni el QR a terceros; el consentimiento nDSG no cambia.
- CA: test con un `fetch` espía: el lector no hace ninguna petición de red. *(QA-13.)*

### 5.8 Seguridad
**REQ-011-39.** THE lector SHALL tratar el PDF como no fiable y abrirlo solo con opciones que existen en `pdfjs-dist@6.5.438`: `maxImageSize`, `useSystemFonts: false`, `disableFontFace: true`, `verbosity: 0`, sin `enableScripting` (por defecto, desactivado); sin cargar recursos externos y sin escribir a disco. *(Reformulado: `isEvalSupported` no existe, Verified `grep -c` = 0; cierra QA §2.)*
- CA: un test comprueba que cada opción pasada a `getDocument` existe en la versión instalada (falla si pdf.js cambia de nombre).

**REQ-011-40.** THE decodificación SHALL ocurrir solo en el paso `extract` con el token de servicio existente; sin rutas públicas ni parámetros nuevos.

## 6. Validación y pruebas

### 6.1 Fixtures sintéticos (Proposed)
- **Generador:** ampliar `scripts/build-eval-fixtures.mts` con un campo opcional `qrBill` por caso. Dependencia de desarrollo `qrcode` (MIT, `devDependencies`) para los módulos; el PDF se escribe a mano con la imagen como XObject (RGB sin comprimir o Flate con `node:zlib`; gris 1 bit; `ImageMask`; imagen en línea) o con rectángulos `re f` para el vectorial. Determinista.
- **Casos (≥ 22), datos inventados («Muster AG», IBAN de ejemplo):**
  1. Coincidente, IBAN normal con `SCOR`. 2. QR-IBAN con `QRR`. 3. IBAN distinto. 4. Importe distinto. 5. Moneda distinta. 6. `QRR` con control erróneo. 7. QR-IBAN con `NON`. 8. Importe abierto. 9. Sin QR (los 10 actuales). 10. QR de URL. 11. Dos `SPC` distintos. 12. Mismo QR en dos páginas. 13. `SPC` válido + `SPC` inválido. 14. Cabecera `0100`; cabecera con U+202E. 15. Payload de 4.000 caracteres. 16. Nombre `=HYPERLINK(...)`. 17. Acreedor «Müller–Meier» con `’`. 18. QR vectorial con encabezados de pago. 19. QR vectorial **sin** encabezados. 20. QR como imagen de 90×90 y como imagen de 5000×5000 (candidatos omitidos). 21. **PDF «bomba»:** imagen de 4000×4000 y de 12000×12000 (verifican REQ-011-03). 22. QR en página 21 (límite de páginas) y encabezados «Zahlteil» sin QR decodificable. Más un fixture por formato de REQ-011-02 y uno con cruz suiza dibujada.
- Los 10 PDFs actuales no cambian.

### 6.2 TDD
Parser (tabla) → tabla estado × regla (36 combinaciones) → reglas (`tests/validation`) → lector con fixtures → `runExtraction` con lector inyectado (patrón `ExtractionDeps`) → RLS y purga → mensajes DE/EN/ES → pantalla v1 y v2 → e2e. Cada requisito tiene un test que falla antes del código. `eval:extraction` añade: cero lecturas inventadas (un QR inexistente nunca da `read`) y cero `absent` con candidatos omitidos.

### 6.3 Criterio de «terminado»
CA cumplidos y evidencia en `docs/qa/`: `npm test`, `npm run test:rls`, `npm run eval:extraction`, tamaño de bundle, tiempo y memoria del lector en un despliegue Preview (**Pending**, requiere permiso de Vidal).

## 7. Compatibilidad
| Documento | Compatibilidad |
|---|---|
| ADR-0012 (proveedor `local`, sin pago) | Compatible; sin migración (D2) |
| ADR-0014 (planes gratuitos) | Compatible; Unknown si caben tiempo y memoria en Hobby hasta T1 |
| ADR-0010 / spec 004 D4 (`iban_qr` = aviso) | D6 propone cambiarlo: exige enmienda del ADR (T9) |
| ADR-0008 (worker sin credenciales) | Compatible: el worker no se toca (C descartada) |
| ADR-0005 (retención) | Compatible; su tabla no menciona `qr_bill`: línea añadida en T9 |
| Constitución §4.1, §4.2, §5.1, §5.4 | Compatible (REQ-011-29, 12, 31) |

## 8. Cambios de base de datos
- **Recomendado (D2):** ninguno. `qr_bill` es clave meta de `extracted`; RLS forzada de `documents`, purga (`retention_purge.sql:146`) y `save_extraction` ya lo cubren (Verified por QA §6).
- **Alternativa descartada:** columna `documents.qr_bill jsonb` + `save_qr_bill` solo para `service_role` + tests RLS de permitir/denegar. Además exigiría reemplazar la función de purga con `create or replace`: **eso no es una migración solo aditiva** (modifica una función crítica; constitución §3.5 y ADR-0012 §2 piden OK expreso para lo no aditivo). Con D2 nada de esto se toca.

## 9. Decisiones de Vidal
Columna «Decisión» = **Propuesta** hasta aprobación.

| # | Pregunta | Decisión (Propuesta) | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Dónde y con qué se lee? | **Servidor, paso `extract`, imágenes embebidas con `pdfjs-dist` + `jsqr` (A1)**, `jsqr` como dependencia de producción (Apache-2.0, 360 KB) | Worker (C): rompe ADR-0008 §1; navegador (D): no cubre webhook ni email |
| D2 | ¿Dónde se guarda el resumen? | **Clave meta `qr_bill` en `documents.extracted`**, sin migración | Columna propia + función + cambio de la purga (no aditivo, §8) |
| D3 | ¿Gravedad de discrepancias? | **`fail`** en IBAN, importe, moneda y referencia (se aprueba con motivo); **`warn`** en el nombre del acreedor | Todo `warn`: un IBAN distinto en el QR es la señal de fraude más fuerte |
| D4 | ¿QR vectorial? | **No incluido en la primera entrega**: `unreadable` visible; T1 mide la frecuencia con fixtures; si es habitual, **A3** (JS puro) y, si A3 no basta, **A4** (`@hyzyla/pdfium`, WASM, MIT) | Añadir ya A2 `@napi-rs/canvas` (ya en el lock como opcional, pero binario de 35 MB en el runtime donde pdf.js dio problemas) |
| D5 | ¿Se guarda la referencia? | **Sí, dentro de `qr_bill`**; nunca en `validation`, `audit_log`, logs, `supplier_last_iban` ni CSV | No guardarla: pain.001 (S015) tendría que releer el PDF |
| D6 | ¿`iban_qr` pasa a `ok` con `QRR` válida y `qr_iban_match` ok? | **Sí**, con enmienda de ADR-0010 | Dejar el aviso: ruido constante en facturas QR correctas |
| D7 | ¿Varios QR de pago distintos? | **`fail`, sin elegir** | `warn` cruzando con el primero |
| D8 | ¿Dependencia de desarrollo para fixtures? | **`qrcode` (MIT) en `devDependencies`** | Codificador QR propio |
| D9 | ¿Dirección `K` (combinada)? | **Leerla con esquema propio** (los generadores aún la emiten; vigencia Unknown, T1) | Rechazarla como `invalid/address_type`: falsos avisos con facturas antiguas |
| D10 | ¿Qué presupuesto de recursos fija el lector? | **20 páginas, 40 imágenes, 12 Mpx totales, tope por imagen 4 Mpx, 10 MB de PDF, 300 MB de pico**, a confirmar en T1 | Sin tope por documento: DoS medido (1,9 GB con 420 KB) |

**Pregunta abierta, sin propuesta (Vidal decide):** Q1 · `AGENTS.md:10` («Nunca … apliques migraciones en remoto sin petición explícita de Vidal») contradice el ADR-0012 §2 («aditivas sin preguntar»). Esta spec no necesita migración con D2, pero la contradicción afecta al resto de las specs de Fase A y B.

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Migraciones en remoto | `AGENTS.md:10`, regla 5: nunca sin petición explícita de Vidal | ADR-0012 §2: aditivas sin preguntar, informando después. **Sí hay contradicción** (QA-7; la versión anterior de esta spec lo negaba) | Q1 (no se resuelve aquí) |
| Función de purga | Alternativa de D2 la describía como aditiva | `create or replace` de una función crítica no lo es | §8 |
| Límite de función | Encargo: 1024 MB y 250 MB | `vercel.json` no fija memoria ni duración; los 250 MB están en la documentación de Vercel; Hobby sin confirmar | T1 |
| Worker | Encargo: decodificar en el worker | ADR-0008 §1: sin credenciales; el worker no descarga PDFs | D1 |
| `iban_qr` | Spec 004 D4: aviso «requiere referencia QR» | Con QR leído la referencia ya se conoce | D6 |
| Resultado de validación | Spec 004: 11 reglas, versión 1, `.length(RULE_CODES.length)` (`schema.ts:19,45`) | Spec 011: 17 reglas | REQ-011-19 |
| `META_KEYS` | `lib/server/validation.ts:23` | `lib/review/corrections.ts:45`: copia duplicada | REQ-011-30 |
| `@napi-rs/canvas` | Estudio v1: coste nuevo de 35 MB | Ya en `package-lock.json` (1.1.1, `"optional": true`, l.595) como opcional de `pdfjs-dist` | Estudio §4, D4 |
| `isEvalSupported` | Spec v1: «si la versión lo expone» | No existe en 6.5.438 (`grep -c` = 0) | REQ-011-39 |
| Cita de `save_extraction` | v1: `ai_extraction.sql:72` (sobrecarga de 5) | Vigente: de 6 parámetros, `extraction_diagnostic.sql:30` | REQ-011-30 |

## 10. Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | Tiempo, memoria y bundle de `jsqr` + pdf.js en Vercel Hobby | Unknown | T1: Preview con permiso de Vidal; fijar `maxDuration` de `extract` |
| R2 | Campos y límites del Swiss QR de memoria o de fuente secundaria | Unknown | T1: Vidal aporta la guía SIX o permite `www.six-group.com` |
| R3 | QR vectorial habitual en generadores reales | Unknown | `unreadable/vector_suspected` visible (REQ-011-13); D4 |
| R4 | `jsqr` sin versión nueva desde hace años | Unknown | Sustituto `zxing-wasm` (MIT, 3,7 MB) |
| R5 | Cruz suiza oficial | Pending (QA y spike usan aproximaciones) | Fixture con cruz en T3 |
| R6 | Falsos `fail` por pago parcial o anticipo | Proposed | D3: aprobable con motivo; medir |
| R7 | PDF escaneado sin texto: sin encabezados, queda `absent` si no hay candidatos | Verified (por diseño) | Límite documentado; OCR es S013 |
| R8 | nDSG: nombre del acreedor (posible persona física); deudor no guardado | Proposed | REQ-011-12/31 |
| R9 | Evasión del cruce con QR vectorial o imagen fuera de límites | **Mitigado en el diseño** (REQ-011-13: cualquier candidato omitido da `unreadable`); queda el caso de un PDF que oculta el QR en un trazado no sospechoso | `vector_suspected` por densidad de rectángulos; el umbral se mide en T1 |
| R10 | Esquema v2 rompe pantallas con v1 | Pending | Test de pantalla v1 y v2 (REQ-011-19) |
| R11 | Falsos `unreadable` por trazados vectoriales densos de logos | Unknown | Medir tasa de falsos avisos en T1 con fixtures de logos vectoriales |
| R12 | DoS por PDF de terceros | Mitigado en el diseño; sin comprobar en Vercel | REQ-011-03 y fixtures bomba |

## 11. Siguiente paso
Aprobación de Vidal (spec + plan + D1–D10 y Q1). Después, T1 (estándar + Vercel Preview con su permiso) antes de congelar tests.

## 12. Cierre de hallazgos de la QA independiente
| Hallazgo (`qa-especificacion.md`) | Cierre |
|---|---|
| 1 Bloqueante · `absent` evadible | REQ-011-13, 14, 16, 41; R9 reescrito |
| 2 Bloqueante · límites no forzables | REQ-011-03, D10; fixtures bomba §6.1 |
| 3 Mayor · formatos de imagen | REQ-011-02 |
| 4 Mayor · fail-open `reviewed` | REQ-011-26 |
| 5 Mayor · estados y precedencia | REQ-011-13, 15, 16, 41, 42, 43 |
| 6 Mayor · charset y bytes, `K` | REQ-011-06, 07, 08, §4, D9 |
| 7 Mayor · contradicción AGENTS/ADR-0012 | §8, Diferencias, Q1 (sin resolver) |
| 8 Mayor · fuente del texto de la heurística | REQ-011-14 |
| 9 Menor · `iban_qr` | REQ-011-28 (T9: enmienda de ADR-0010) |
| 10 Menor · «Usar valor del QR» | REQ-011-29 |
| 11 Menor · transliteración | REQ-011-24 |
| 12 Menor · CA indeterminado | REQ-011-10 |
| 13 Menor · CA de 36–38 | REQ-011-36, 37, 38 |
| 14 Menor · cita de la migración | REQ-011-30 |
| 15 Menor · ADR-0005 | REQ-011-31 (T9) |
| 16 Menor · cifras | Estudio §2 (nota de `qrcode`); medir con facturas reales de varias páginas en T1 |
| §2 · `isEvalSupported`, `@napi-rs/canvas` en el lock, WASM | REQ-011-39; Diferencias; Estudio §4 (A4); D4 |
| Sigue **abierto** | Todo lo normativo de SIX (R2), Vercel (R1), generadores reales (R3), cruz oficial (R5): son T1 y T3, no se cierran redactando |

---
© 2026 VIDAL ECOSYSTEM.
