# QA de especificación · Spec 011 · QR-factura suiza

- **Revisor:** revisión **independiente** (roles `qa` + `security`); no redactó la spec ni el estudio. **Fecha:** 2026-12-18.
- **Alcance:** `specs/011-qr-factura-suiza/spec.md` y `estudio-tecnico.md`, contra constitución, `AGENTS.md`, `MEMORY.md`, specs 004/005/006, ADR 0005/0008/0010/0012/0014, código y migraciones.
- **Etiquetas:** Verified (comprobado por mí, con comando o lectura) · Reproduced (medición del estudio repetida por mí) · Unknown · Proposed.
- **No se tocó** el repo salvo este informe. Todas las pruebas están en `/tmp/claude-0/s/847178001754/scratchpad/qa011/` (`t.mjs`, `bomb.mjs`, `dense.mjs`, `eci.mjs`, `cross.mjs`, `onebit.mjs`).

## Veredicto: **Apto con cambios**
La dirección (A1, servidor, sin migración, el QR nunca escribe datos) es correcta y compatible con ADR/constitución. Pero hay **2 bloqueantes** (evasión trivial del cruce y límites de recursos que no se pueden hacer cumplir como están escritos) que deben corregirse en la spec **antes** de que Vidal la apruebe, y 6 mayores. Ninguno obliga a rediseñar.

## 1. Citas `archivo:línea`
| Cita | Resultado |
|---|---|
| `next.config.ts:13-21` | Verified (`serverExternalPackages` l.14, `outputFileTracingIncludes` l.19-21) |
| `lib/validation/schema.ts:19,45` | Verified (versión l.19; `.length(RULE_CODES.length)` l.45) |
| `lib/server/validation.ts:23`, `lib/review/corrections.ts:45` (`META_KEYS` duplicado) | Verified |
| `lib/server/extraction.ts:75-80` | Verified (`getStoragePath`/`downloadPdf` en l.79-80) |
| `lib/ai/providers/local.ts:1-4`, `pdf-text.ts:1-9` | Verified |
| `20261106200802_ai_extraction.sql:72` | Verified pero **obsoleta**: es la sobrecarga de 5 parámetros; la vigente es la de 6 (`20261120180000_extraction_diagnostic.sql:30-39`, misma comprobación `jsonb_typeof = 'object'`). Citar la vigente (hallazgo 14). |
| `tests/unit/theme.test.ts`, `scripts/build-eval-fixtures.mts`, `ExtractionDeps` | Verified |
| «`vercel.json` no fija memoria ni duración» | Verified (solo `regions` y `framework`) |
| «Spec 004 D1 = 0,05» | Verified (`specs/004…:63`) |

Ninguna cita falla. Una está desfasada (14).

## 2. Estudio técnico
### Reproducido (Reproduced)
| Medición del estudio | Mi resultado |
|---|---|
| S1 `jsqr` 360 KB, Apache-2.0, sin dependencias | Reproduced: `du -sk node_modules/jsqr` = 360; `npm view jsqr` → 1.4.0, Apache-2.0 |
| S4 PDF con QR como imagen → `getOperatorList` + `paintImageXObject` + `page.objs.get` → jsQR, sin canvas | Reproduced (`t.mjs`, `pdfjs-dist@6.5.438` legacy, Node 22.23.5, PNG vía `pdf-lib`): 24–95 ms, payload idéntico a 3, 4 y 6 px/módulo |
| Payload idéntico | **Ampliado**: el spike solo usó ASCII. Con `ü Ä –` y `\r\n` también idéntico (`t.mjs`); con ECI 26 + UTF-8 y `€ ’` (`eci.mjs`) también |
| S5 parche central | Reproduced con una cruz aproximada (caja blanca 7/46 del lado con cruz; no es la cruz oficial) en v10/v20/v25 a 2, 3 y 4 px/módulo: todas OK (`cross.mjs`). Payload de 655 caracteres también OK (`dense.mjs`) |

No pude reproducir S3 (A2 sobre canvas), S6 ni nada en Vercel.

### Nuevo (no está en el estudio)
- **PDF bomba (Verified, `bomb.mjs`).** Un PDF de **47 KB** con una imagen Flate blanca de 4000×4000 → 0,9 s y 371 MB de pico. Uno de **420 KB** con 12000×12000 (144 Mpx) → **10,2 s y 1,9 GB de RSS**, de los que jsQR (síncrono) tarda 6,9 s. Con `getDocument({ maxImageSize: 1_000_000 })` la imagen no se decodifica (69 ms, 169 MB de pico). La opción existe en 6.5.438 (`grep` en `legacy/build/pdf.mjs`).
- **Formatos de imagen (Verified, `onebit.mjs`).** Una imagen 1 bit (DeviceGray, 1 bpc) llega como `kind: 1` empaquetado (≈0,127 bytes/píxel): un cálculo de canales por `data.length/(w·h)` falla. Un `ImageMask` va por `paintImageMaskXObject`, con otra estructura (`data, width, height, interpolate, count`); existe también `paintInlineImageXObject`. El spike y REQ-011-02 solo cubren RGB/RGBA/gris de 8 bit.
- **`isEvalSupported` no existe en `pdfjs-dist@6.5.438`** (`grep -r` en todo el paquete: 0 coincidencias). El «Unknown» de REQ-011-39 queda resuelto: la opción no está.
- **`@napi-rs/canvas` ya está en `package-lock.json`** (1.1.1, `node_modules/@napi-rs/canvas` l.595 y `-linux-x64-gnu` l.765) como dependencia opcional de `pdfjs-dist` (`optionalDependencies: { "@napi-rs/canvas": "^1.0.13" }`). El estudio presenta los 35 MB de A2 como coste nuevo; en realidad la dependencia ya se instala. Unknown si el trazado de Vercel la incluye hoy.

### ¿A1 es sensata para Vercel Hobby?
Sí como base: JS puro, +0,4 MB, rápida con imágenes razonables, nada sale de Suiza. Pero solo es segura con los cambios de los hallazgos 1, 2 y 3. Memoria/tiempo en Hobby: **Unknown** (no verificable aquí). Recomiendo fijar `export const maxDuration` en la ruta `extract` y medirlo en T1.

### Opciones omitidas o mal pesadas
- **Rasterizador WASM** (p. ej. `@hyzyla/pdfium`, MIT, 14 MB desempaquetado según `npm view`): sin binario nativo y cubre vectorial; no se evalúa. `mupdf` queda descartado por AGPL (Unknown, comprobar).
- **A2** se pesa con un coste que ya existe parcialmente (ver arriba).
- Bien descartadas: C (rompe ADR-0008 §1) y D (no cubre webhook/email; dato declarado por el cliente).

## 3. Parser del Swiss QR
`www.six-group.com`, `paymentstandards.ch`, Wikipedia y `swiss-qr-invoice.org` están bloqueados por el proxy (HTTP 403). No pude leer la IG de SIX: **todo lo normativo sigue Unknown**. Fuente secundaria alcanzable: el generador open source **`swissqrbill` 4.4.4 (MIT, schoero)** desde el registro npm (`lib/esm/shared/qr-code.js`, `validator.js`, `utils.js`). Es un implementador, no la norma.

| Punto de la spec | Contraste | Estado |
|---|---|---|
| Orden y nº de líneas (SPC, 0200, 1, IBAN, 7 de acreedor, 7 reservadas, importe, moneda, 7 de deudor, tipo, ref., info, EPD, +bookkeeping/AV) | Coincide con `generateQRData` | Secundario; norma Unknown |
| Separador | El generador usa `\n` (LF); la spec acepta CRLF y LF | OK |
| Líneas tras `EPD` opcionales (mínimo 31) | El generador las omite si no hay datos | Secundario: resuelve la duda de §4 |
| Longitudes (nombre 70, calle 70, nº 16, CP 16, localidad 35, país 2, mensaje 140, AV 100) | Coinciden en `validator.js` | Secundario |
| IBAN 21 car., `CH`/`LI`; moneda CHF/EUR | Coincide | Secundario |
| Matriz QR-IBAN ⇒ `QRR` (27 dígitos, control mod 10); IBAN normal ⇒ no `QRR`, referencia ≤ 25 | Coincide (`ACCOUNT_IS_QR_IBAN_BUT_REFERENCE_IS_REGULAR`, `ACCOUNT_IS_REGULAR_IBAN_BUT_REFERENCE_IS_QR`) | Secundario |
| Codificación | El generador antepone un segmento **ECI 26** (UTF-8) y usa EC nivel M, versión 10–25. jsQR lo decodifica (`eci.mjs`) | Verified |
| 997 como máximo | `v25-M` no admite 997 con ECI en mi prueba de capacidad (admite entre 900 y 997); 997 es un límite en **bytes**, no en caracteres | Unknown; ver hallazgo 6 |
| Importe `0.00` válido | El generador omite el importe si no hay; no aclara `0.00` | Unknown |
| Dirección `K` | Spec dice «en retirada»; no pude verificar fecha ni vigencia | Unknown |
| Juego de caracteres | **El generador no filtra caracteres**: un nombre con `–`, `’` o `€` sale tal cual | Hallazgo 8 |

Lo que depende de memoria y debe quedar como Unknown hasta T1: el juego exacto de caracteres, el máximo de 997, `0.00`, la vigencia de `K`, la versión 2.4 y sus fechas, y qué líneas pueden omitirse.

## 4. Hallazgos

### Bloqueantes
**1. `absent` es evadible: el cruce solo funciona si el atacante deja cabeceras de pago (REQ-011-13/14/03, R9).**
- Evidencia: REQ-011-14 exige *a la vez* «Zahlteil/Empfangsschein» y un QR no decodificado. Un PDF con el QR vectorial, o como imagen <100×100 o por encima del límite, o en la página 11, y **sin esas cabeceras en texto** (o con ellas como imagen/curvas), devuelve `absent` → las seis reglas `qr_*` en `ok` → sin aviso. R9 («`unreadable` sale en aviso, nunca en `ok`») es falso en ese caso. REQ-011-03 además dice que el exceso de límites «devuelve el estado `limit`», estado que no existe en la lista de REQ-011-13.
- Cambio: `absent` solo si el PDF se procesó **entero** (todas las páginas e imágenes dentro de límites, con el recuento de candidatos descartados = 0) y no hubo ningún QR. Cualquier imagen omitida por tamaño/tipo, página no leída, límite alcanzado o trazado vectorial grande (≥ N rectángulos) ⇒ `unreadable` (`qr_payload` en `warn`), **con o sin cabeceras**. Las cabeceras solo aportan la causa. Corregir REQ-011-03 (`limit` es una causa de `unreadable`) y reescribir R9 con el límite real: facturas sin QR visible siguen en `absent`.

**2. Los límites de REQ-011-03 no se pueden hacer cumplir como están (Verified, `bomb.mjs`).**
- Evidencia: 420 KB de PDF → 144 Mpx → 10 s y 1,9 GB. «Ignorar imágenes de más de 16 Mpx» se evalúa *después* de que pdf.js las decodifica; los «3 s de reloj» no interrumpen `jsQR` (síncrono, 6,9 s). Con la memoria de Hobby (Unknown) esto es un DoS por documento (el webhook acepta PDF de terceros).
- Cambio: la spec debe exigir `getDocument({ maxImageSize })` (comprobación previa a la decodificación), límite de bytes del PDF y de páginas **antes** de abrirlo, y un tope de píxeles por imagen mucho más bajo (un QR de 46 mm a 600 dpi son ~1 100 px; sugiero ≤ 4 Mpx, a validar en T1). Sustituir el «reloj de 3 s» por presupuesto comprobado entre imágenes más un tope de píxeles totales; no depender del temporizador. CA: PDF de 12000×12000 ⇒ `unreadable/limit` en < 1 s y sin superar un pico de memoria fijado. Añadir esos dos PDFs al conjunto de fixtures (hoy el caso «imagen de 20.000×20.000» está en el CA de REQ-003 pero no en §6.1).

### Mayores
**3. Cobertura de imágenes afirmada sin prueba (REQ-011-02).** El CA lista RGB/RGBA/gris; en la práctica hay 1 bit empaquetado (`kind: 1`), `ImageMask` e imágenes en línea (Verified, `onebit.mjs`). Un QR de 1 bit es muy habitual en generadores. Cambio: REQ-011-02 debe enumerar los tres operadores y los `kind` de pdf.js (1, 2, 3), con un fixture por cada uno; lo no soportado es `unreadable` (hallazgo 1), nunca `absent`.

**4. Posible fail-open al leer el QR guardado (REQ-011-26/30).** `saveReview` construye `reviewed` con `applyCorrections(effectiveInvoice(...))`, que pasa por `invoiceExtraction.parse` y **descarta las claves meta** (`lib/review/corrections.ts:62-103`): `reviewed` nunca contiene `qr_bill`. Si el implementador lee el QR de `reviewed ?? extracted` (el patrón actual para los datos), tras la primera corrección todas las reglas `qr_*` pasarían a `ok` («sin QR»). Cambio: REQ-011-26 y REQ-011-30 deben decir que `qr_bill` se lee **siempre** de `documents.extracted`, que `reviewed` no lo contiene, y añadir un CA: «corregir un campo y recalcular con `reviewed` ya existente mantiene el `fail` de IBAN». Definir además qué pasa si `qr_bill` existe pero no cumple su esquema Zod: `warn` en `qr_payload`, nunca `ok`.

**5. Estados incompletos (REQ-011-13/15/16/17, §5.4).** (a) `skipped` no figura en la columna `ok` de `qr_payload`. (b) No se dice qué valen `qr_iban_match`, `qr_amount_match`, etc. con `invalid`, `unreadable` o `multiple` («sin QR → ok» no es obvio ahí). (c) Un `SPC` válido más otro inválido: ¿`multiple`, `invalid` o `read`? (d) REQ-011-16 («URL única ⇒ `absent`») contradice REQ-011-14 si hay cabeceras. (e) `limit` no es estado. (f) Falta el esquema Zod de `qr_bill` (campos, qué se guarda con `absent`, versión del lector). Cambio: tabla estado × regla completa, con precedencia (`multiple` > `invalid` > `unreadable` > `read`).

**6. Charset de REQ-011-06 más estricto que los generadores reales (Verified en `swissqrbill`: no filtra).** Un acreedor «Müller–Meier» o con `’` produce `invalid` y se pierde el cruce de IBAN/importe (falso aviso, y sin QR guardado). Además el límite es en **bytes** UTF-8 (997), no en caracteres, y la dirección `K` usa las líneas 8–10 de otra forma (línea 8 hasta 70 y CP/localidad vacíos), cosa que el esquema único de REQ-011-08 no contempla. Cambio: estricto en IBAN, importe, moneda, referencia y cabecera; tolerante en texto libre (nombre, calle) salvo controles C0/C1, bidi y ancho cero; contar bytes; esquemas separados para `S` y `K` o rechazar `K` explícitamente (decisión de Vidal, con la vigencia Unknown).

**7. `AGENTS.md` regla 5 sí contradice ADR-0012 §2, y la spec dice que no (§8).** `AGENTS.md:10`: «Nunca … apliques migraciones en remoto sin petición explícita de Vidal». ADR-0012 §2: «Migraciones aditivas sin preguntar … lo informa después». La spec afirma «no se detecta contradicción»; es un texto contra otro y el encargo pedía señalarlo. Además, la alternativa descartada incluye `create or replace` de la función de purga: **no es solo aditivo** (modifica una función crítica; §3.5/ADR-0012 pide OK para lo no aditivo). Cambio: reescribir §8 señalando la contradicción (sin elegir) y quitar «aditiva» de esa alternativa. Con D2 (sin migración) no bloquea nada.

**8. Heurística de cabeceras sin fuente de texto definida (REQ-011-14).** `AiProvider` no expone el texto; con OpenAI/Anthropic habría que volver a llamar a `pdfTextLines` (tercer parseo del mismo PDF; lanza si el PDF está corrupto, como `local`). La spec no dice quién lo hace ni cómo se acota. Cambio: indicarlo y sujetarlo al mismo presupuesto del hallazgo 2.

### Menores
**9. D6/REQ-011-28 (`iban_qr` → `ok`).** Debe exigir que el IBAN del QR sea el del texto y `qr_iban_match` = `ok`; si no, el QR confirma una referencia de otro IBAN. Además cambia una decisión de ADR-0010/spec 004 D4: requiere enmienda de ADR, no solo spec.

**10. REQ-011-29, «Usar valor del QR».** No dice si aplica al instante o rellena el formulario. El valor debe leerse **en servidor** de `extracted.qr_bill`, nunca enviarlo el cliente; si no, el botón es un canal de escritura arbitrario. El «mismo rol» está bien; añadir CA de 403 para un rol sin permiso.

**11. REQ-011-24 (`qr_creditor_match`).** Quitar tildes no empareja «Müller»/«Mueller» (falso `warn`); contemplar la transliteración alemana. Umbral Proposed: aceptable si se mide.

**12. REQ-011-10/CA con «Unknown, decidir tras T1».** Un CA no puede ser indeterminado: marcar el caso `0.00` como pendiente de T1 y excluirlo del TDD hasta entonces.

**13. REQ-011-36/37/38 sin CA** (EARS bien formado, pero sin criterio verificable). Añadir uno por requisito.

**14. Migración citada.** Citar la sobrecarga vigente de `save_extraction` (`20261120180000_extraction_diagnostic.sql:30`); coexisten dos (5 y 6 parámetros) y ambas aceptan cualquier objeto jsonb.

**15. ADR-0005.** Su tabla no menciona `qr_bill`. Añadir una línea (vive en `extracted`, 90 días) para que la retención quede documentada (constitución §5.5).

**16. Cifras menores.** `qrcode` pesa 1,4 MB en disco (`du -sk` = 1424), no 135 KB (¿tamaño del paquete sin dependencias?); irrelevante porque es `devDependency`. `jsqr` 1.4.0 sigue siendo la última versión (R4 sigue Unknown). `getOperatorList` también analiza fuentes y texto: medir con facturas reales de varias páginas, no solo con una imagen.

## 5. Contradicciones, EARS, CA, IDs
- IDs REQ-011-01…40: continuos, sin duplicados. EARS correcto en general. Falta CA en 36–38 (hallazgo 13); CA indeterminado en REQ-011-10 (12).
- Contradicciones internas: 1 (R9/REQ-014/REQ-003), 5d (REQ-016/REQ-014). Con ADR: AGENTS/ADR-0012 (7), `iban_qr` (9). Sin contradicción con constitución §4.1, §4.2, §5.1, §5.4: el QR no escribe campos (REQ-029 correcto) y los logs solo llevan código.

## 6. nDSG / RLS / retención (comprobado en migraciones)
- **D2 «sin migración» es cierto (Verified).** `save_extraction` (ambas sobrecargas) solo exige objeto jsonb; `documents.extracted` es una columna, la RLS forzada es de tabla (`20261105225600_document_intake.sql`), y la purga `20261112120000_retention_purge.sql:146` pone `extracted = null`, que borra `qr_bill`. `duplicate_key`, `supplier_key` y `supplier_last_iban` leen rutas concretas (`{iban,value}`…), no iteran claves: la clave nueva no los afecta. `review_document` compara `p_reviewed` con la base por claves: `qr_bill` no está en `reviewed`, sin efecto en el `audit_log`.
- Sin `qr_bill` en `reviewed`, la purga no deja copia. `audit_log` solo recibe nombres de campo (ADR-0013). OK.
- Riesgo residual: el nombre del acreedor puede ser una persona física (autónomo); mismo régimen que `supplier_name` hoy. Aceptable; documentarlo (hallazgo 15).
- `VALIDATION_SCHEMA_VERSION = 2` y lectura de v1: **necesario y viable.** `app/(app)/panel/[id]/revision/page.tsx:40` y `[docId]/page.tsx:75` hacen `validationResult.safeParse(doc.validation)`; con el esquema actual, cualquier documento v1 (11 reglas) dejaría de parsear al subir a 17. REQ-011-19 lo prevé; falta decir que `tests/rls/*` y `tests/unit/validation-step.test.ts` (que fijan `schema_version: 1`) siguen verdes y añadir un test de pantalla con v1 y v2 (R10 ya lo anota).

## 7. Seguridad (resumen)
| Vector | Estado |
|---|---|
| Payload malicioso (HTML, `=HYPERLINK`, bidi, NUL, 4 000 caracteres) | Cubierto (REQ-006/007/018); falta el filtro del hallazgo 6 sin perder cruce |
| PDF bomba / imagen enorme | **No cubierto** (hallazgo 2, medido) |
| Logs y `audit_log` con valores | Cubierto (REQ-011-25/31) |
| Falsos `fail` | Documentado (R6); aprobable con motivo (REQ-B5-04) |
| Falsos `ok` por evasión | **No cubierto** (hallazgo 1) y fail-open (4) |
| Ataque de mismatch (texto = IBAN previo, QR = IBAN atacante) | Cubierto por `qr_iban_match` (REQ-027), siempre que no se evada con el hallazgo 1 |
| Ejecución de JS del PDF | `isEvalSupported` no existe en 6.5.438; reformular REQ-011-39 con las opciones reales (hallazgo de §2) |

## 8. Cambios solicitados antes de aprobar (resumen)
1, 2 (bloqueantes) · 3, 4, 5, 6, 7, 8 (mayores) · 9–16 (menores). Tras corregir, repetir esta QA solo sobre los puntos tocados.

## 9. Qué sigue Unknown
Comportamiento en Vercel Hobby (tiempo, memoria, bundle, `maxDuration`); la IG de SIX en su detalle; QR reales de generadores comerciales (JPEG, JBIG2, girados, vectoriales); la cruz suiza oficial; vigencia de la dirección `K`; licencia/tamaño de alternativas WASM; si el trazado de Vercel ya incluye `@napi-rs/canvas`.

---
© 2026 VIDAL ECOSYSTEM.
