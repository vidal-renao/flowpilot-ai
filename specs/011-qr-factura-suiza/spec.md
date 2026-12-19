# Spec 011 · QR-factura suiza: leer y cruzar

- **Estado:** Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal. Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-12-19 (revisión tras `qa-especificacion.md`, `qa-cierres.md` y `qa-tercera-pasada.md`).
- **Viene de:** Hoja de ruta Fase A (S011). Spec 004 (reglas, `iban_qr`, REQ-B4-06), spec 005 (revisión, REQ-B5-03/04), spec 006 (fallo técnico ≠ sin datos), ADR-0005, ADR-0008, ADR-0010, ADR-0012, ADR-0014; constitución §4.1, §4.2, §5. **Comparte `lib/validation/schema.ts` con la spec 010** (ver §7, D13).
- **Estudio técnico:** [`estudio-tecnico.md`](./estudio-tecnico.md). **QA independiente:** [`qa-especificacion.md`](./qa-especificacion.md) (1.ª) y [`qa-cierres.md`](./qa-cierres.md) (2.ª) y [`qa-tercera-pasada.md`](./qa-tercera-pasada.md) (3.ª). Cierre de hallazgos en §12.
- **Etiquetas:** Verified · Implemented · Proposed · Pending · Unknown.

## 1. Objetivo
Leer el Swiss QR Code de la QR-factura del PDF (IBAN o QR-IBAN, referencia QRR/SCOR/NON, importe, moneda y acreedor) y cruzarlo con los campos extraídos del texto. Cualquier discrepancia, y cualquier QR que no se pudo comprobar, va a revisión humana con un motivo claro; el sistema **nunca corrige solo** (constitución §4.1 y §4.2).

Lo que el sistema afirma con `absent` es solo: «ningún QR `SPC` decodificado en lo que se examinó, y no quedó nada sin examinar». **No** afirma que la factura no tenga QR-factura: un QR dibujado de forma que el lector no lo reconoce, o una imagen que jsQR no logra leer, puede quedar `absent` (R9). El cruce es una defensa contra errores y fraudes comunes, no una garantía.

## 2. Estudio técnico (resumen; detalle en `estudio-tecnico.md`)

| Opción | Coste 0 | nDSG | Vercel Hobby | Mantenimiento | Veredicto |
|---|---|---|---|---|---|
| A1 · Servidor, imágenes embebidas, `pdfjs-dist` + `jsqr`, sin canvas, con prefiltro `pdf-lib` (D14) | Sí | Sí | **Sí** en teoría (+0,4 MB de `jsqr`; `pdf-lib` 19,4 MB desempaquetados); Unknown medido en Vercel | Bajo-medio | **Recomendada**, con límites forzables (REQ-011-03, 46) y aislamiento (REQ-011-44, D11) |
| A2 · Rasterizar con `@napi-rs/canvas` (ya en `package-lock.json` como opcional de `pdfjs-dist`, v1.1.1) | Sí | Sí | Unknown (35 MB nativos) | Medio | Opción de D4 |
| A3 · Pintar rectángulos vectoriales a mano (JS puro) | Sí | Sí | Sí en teoría | Medio-alto | Opción de D4 |
| A4 · Rasterizador WASM `@hyzyla/pdfium` (MIT, 14 MB; `mupdf` descartado por AGPL-3.0) | Sí | Sí | Unknown | Medio | Opción de D4; no medida |
| C · Decodificar en el worker (PC de Vidal) | Sí | Sí | Fuera de Vercel | Alto (ADR-0008 §1) | Plan B, otra spec |
| D · Navegador al subir | Sí | Sí | Sí | Bajo | **Descartada** |
| E · Solo texto impreso | Sí | Sí | Sí | Bajo | Complemento, no cumple el objetivo |

- **Verified (spike y repetición independiente de QA):** jsQR decodifica el payload sintético desde PNG y desde un PDF con imagen embebida sin canvas (74 ms spike; 24–95 ms QA), con UTF-8/ECI y cruz aproximada. Un QR vectorial no produce imagen en pdf.js.
- **Verified (QA 1.ª y 2.ª, medido):** `maxImageSize: 4_000_000` evita decodificar una imagen de 12000×12000 (2 010 ms y 944 MB sin límite → 60 ms y 102 MB con límite). **Pero** una imagen omitida por `maxImageSize` **no aparece** en la lista de operadores (QA 2.ª, R2).
- **Verified (2.ª y 3.ª pasada):** una imagen omitida por `maxImageSize` no emite su operador. Con `q cm /I Do Q` pelado pdf.js deja `save, transform, restore` (un «hueco»), pero el hueco **no es fiable**: sin `q`, con `gs`, con color de relleno, con un segundo `cm` o con `clip` la imagen de más de 4 Mpx desaparece **sin dejar rastro**, y un `q cm Q` vacío legítimo da un falso hueco (3.ª pasada, `t1.mjs` y `t2.mjs` en `/tmp/claude-0/s/847178001754/scratchpad/qa011c/`). **El hueco se descarta como mecanismo** (REQ-011-46).
- **Verified (3.ª pasada, repetido en esta revisión con `pre.mjs`):** un prefiltro con `pdf-lib` lee `Width` y `Height` de los XObject de imagen antes de abrir pdf.js (4–11 ms, ≈ 60–67 MB de RSS por PDF) y detecta una imagen de 5000×5000 se pinte como se pinte (casos `huge`, `bare`, `gs`, `a12k`, `a4k`). Con `zlib.inflateSync(buf, { maxOutputLength })` y un tope de 1 MB inflado también marca los PDFs vectoriales de 100 000 y 300 000 operadores; el de 50 000 pasa (832 KB inflado) y cuesta 185 MB.
- **Verified (QA 2.ª, R4):** jsQR es síncrono y su coste depende del contenido: 4 Mpx en blanco 123 ms; ruido aleatorio 9,2 s; damero de 1 px **43,1 s** (2 Mpx: 7,3 s; 1 Mpx: 2,8 s). El modelo «≈ 0,05 s/Mpx» de la primera versión era **falso** y se elimina.
- **Verified (2.ª y 3.ª pasada, R5):** `getOperatorList` sin tope en un PDF vectorial: 117 KB (50 000 operadores) → 0,31 s y 185 MB; 231 KB (100 000) → 233 MB; **687 KB (300 000) → 1,46 s y 432 MB** (la 2.ª pasada midió 415 MB con 683 KB; vale la cifra de la 3.ª); 3,4 MB (1 500 000) → 7,7 s y 1,57 GB. El mismo PDF con `getTextContent` cuesta 0,8 s y 174 MB. Un tope de bytes comprimidos no lo acota; un tope de bytes **inflados** sí (REQ-011-46).
- **Unknown:** Vercel Hobby (tiempo, memoria, `maxDuration`, bundle); disponibilidad de `worker_threads` y si `resourceLimits` cubre la memoria de `ArrayBuffer`; QR de generadores reales, JPX/JBIG2, QR girados; cruz suiza oficial; todo lo normativo de SIX (§4).
- **Recomendación:** A1 con límites forzables y aislamiento del lector (D11), con «no se pudo comprobar» como estado visible. Si T1/T2/T10 miden que no cabe o que el vectorial es habitual: A3, luego A4 (D4).

## 3. Alcance
| Entra | No entra |
|---|---|
| Lector de QR en el paso `extract`, independiente del proveedor de IA | OCR o lectura de imágenes sin QR (S013) |
| Parser estricto del payload Swiss QR v0200 con Zod | QR EPC/SEPA (`BCD`), códigos de barras, otros QR: se ignoran |
| 6 reglas nuevas (`qr_*`) y ampliación del esquema de validación (D13) | Aprobación automática (sigue D6 de la spec 004) |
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

**REQ-011-02.** THE lector SHALL decodificar imágenes embebidas del PDF con `pdfjs-dist` y `jsqr`, sin canvas ni binarios nativos (opción A1, sujeta a D4), cubriendo **los tres operadores** `paintImageXObject`, `paintInlineImageXObject` y `paintImageMaskXObject` y los `kind` de pdf.js 1 (1 bit empaquetado), 2 (RGB) y 3 (RGBA).
- CA: un fixture por combinación (RGB, RGBA, gris 8 bit, gris 1 bit empaquetado, `ImageMask`, imagen en línea) decodifica un payload idéntico al original.
- CA: la conversión a RGBA usa `kind` y las dimensiones, nunca `data.length/(ancho·alto)`.
- CA: un formato no soportado (p. ej. un fixture JPX o JBIG2; comportamiento Unknown hasta T6) nunca produce `absent`: produce `unreadable/unsupported_image`.
- CA: ninguna dependencia nueva de producción incluye binarios nativos.

**REQ-011-03.** THE lector SHALL imponer límites **antes de decodificar** y SHALL tratar como no examinado todo lo que no pudo mirar. **Regla explícita: toda imagen que supere el presupuesto, toda página, operador o recurso no examinado, y todo límite alcanzado dan `unreadable`, nunca `absent`.** Mecanismos (Verified salvo lo indicado):
1. **Bytes:** PDF de más de 10 MB → no se abre; `unreadable/limit`.
2. **Prefiltro previo a pdf.js (REQ-011-46):** dimensiones de todas las imágenes y tamaño inflado de los streams.
3. **Memoria de decodificación:** `getDocument({ maxImageSize: 4_000_000 })` como segunda barrera dentro de pdf.js. Las imágenes que omite no emiten operador y **no se detectan por ahí**: las detecta el prefiltro.
4. **Imágenes decodificadas:** solo las casi cuadradas (relación 0,8–1,25) de al menos 100 px de lado, según los argumentos `[id, ancho, alto]` del operador; las demás no son candidatas (logos y banners) salvo que superen el tope de 4 Mpx, que lo decide el prefiltro (REQ-011-46).
5. **Coste de jsQR (síncrono) y reescalado (T-4):** una candidata de hasta 1 Mpx se decodifica tal cual. Una de más de 1 Mpx se reescala **una vez** (promedio de bloques) a ≤ 1 Mpx; **si no decodifica, el estado es `unreadable/not_decoded`, nunca `absent`**: un QR de 3 px/módulo en 2000×2000 se rompe al reducirlo a la mitad (3.ª pasada, `t3.mjs`) y no puede acabar como «sin QR». ≤ 4 candidatas y ≤ 2 Mpx totales tras reescalar (1 Mpx sin aislamiento). Cifras medidas del peor caso: damero de 1 px, 2,5–2,9 s a 1 Mpx y 7,3–7,8 s a 2 Mpx; ruido 9,2–10,8 s a 4 Mpx. El presupuesto de reloj de 3 s se comprueba **entre** candidatas, así que el peor caso real sin aislamiento es **≈ 3 s + una candidata ≈ 6 s** (dos candidatas de 1 Mpx: 5,2 s medidos), no 3 s. Lo que corta una llamada colgada es REQ-011-44.
6. **Páginas e imágenes:** ≤ 20 páginas, ≤ 40 imágenes por documento; más → `unreadable/limit`.
7. **Operadores:** el lector corta al superar 300 000 operadores acumulados (`unreadable/limit`), evaluado **después** de construir la lista de la página. Lo que acota la memoria de esa llamada es el tope de bytes inflados del prefiltro (REQ-011-46): con el tope de 1 MB, el peor caso medido es ≈ 185 MB (832 KB inflados); extrapolado a 1 MB ≈ 230 MB (Proposed).
- CA: los PDFs de 4000×4000 px (47 KB) y 12000×12000 px (420 KB) dan `unreadable/limit` en < 1 s.
- CA: un PDF cuyo único contenido es un QR-imagen de 5000×5000 px da `unreadable/limit`, no `absent`, **con cada una de las formas de pintarlo**: `bare` (sin `q`), `gs`, `fill`, `two_cm`, `clip` y envuelta en `q cm Q`.
- CA: un PDF con un `q cm Q` vacío y sin imágenes grandes **no** da `unreadable` por ello.
- CA: los fixtures «ruido 2000×2000» y «damero 2000×2000» terminan con `unreadable/limit` o `unreadable/not_decoded` en el tiempo fijado y sin 500; una candidata de 2000×2000 con QR de 3 px/módulo da `unreadable/not_decoded`.
- CA: los 10 PDFs actuales de `tests/eval/` pasan el prefiltro sin aviso. **Límite del CA:** son 10 documentos generados a mano (14–30 operadores, ningún `constructPath`); no dicen nada sobre PDFs de Word, LibreOffice o bancos (R11, T-5): la calibración con PDFs reales anonimizados es T10 y la aportan Vidal (Pending).

**REQ-011-04.** IF el lector lanza una excepción, THEN THE API SHALL atraparla dentro del lector, registrar solo el código `qr_reader_error` y devolver `unreadable` con causa `reader_error`; la extracción SHALL continuar.
- CA: un fallo del lector no cambia el resultado de `runExtraction` y no dispara el reintento de la cola.
- CA: nunca se confunde con `absent`.

**REQ-011-44.** THE lector SHALL estar aislado de un fallo de recursos y un fallo de recursos SHALL NOT reintentarse como transitorio (ADR-0008: 4 intentos).
1. **Aislamiento (D11, Proposed; Unknown en Vercel Hobby):** el lector (prefiltro incluido) corre en un `worker_threads` con `resourceLimits` y `terminate()` por tiempo (3 s por candidata decodificada, 5 s por documento); si el hilo muere o se corta, estado `unreadable/limit`. `maxOldGenerationSizeMb` limita el heap de V8, **no** la memoria de `ArrayBuffer`; que cubra la de pdf.js es Unknown (T10).
2. **Sin reintento, y solo si el lector llegó a ejecutarse (T-3):** `runExtraction` registra hoy la llamada del proveedor en `ai_calls` (`recordAiCall`, `status = 'ok'`) **antes** de guardar el borrador (`lib/server/extraction.ts`: tras el proveedor y su validación Zod). El orden propuesto es: proveedor → `recordAiCall(ok)` → **lector** → `save_extraction`. En un intento ≥ 2 el lector se salta con `unreadable/retry_skipped` **solo si** existe, para esa ejecución, una fila de `ai_calls` con `status = 'ok'` de un intento anterior (`flowpilot.ai_calls` tiene `execution_id`, `attempt` y `status`, Verified en `20261106200802_ai_extraction.sql:12-26`; lectura con `service_role`, sin migración): significa que el intento anterior llegó al lector o más allá. Si el intento anterior falló antes (almacenamiento, `provider_error`, `invalid_output`, sin consentimiento), el lector **aún no se había ejecutado** y corre con normalidad.
3. **Coste aceptado:** un fallo posterior al lector (p. ej. al guardar) deja ese documento sin lectura en el reintento y con aviso visible de «no se pudo comprobar»; no se pierde en silencio. Alternativa descartada: marcar el documento con una columna antes de leer (exige migración, §8).
- CA: con un intento anterior sin fila `ai_calls` `ok` (falló el proveedor o el almacenamiento) el lector **se ejecuta** en el intento 2; con una fila `ok` de un intento anterior **no se invoca** y `qr_payload` es `warn`.
- CA: el lector no lee `reviewed` ni la base; recibe los bytes del PDF y el indicador de «ya se ejecutó» calculado por `runExtraction`.

**REQ-011-46.** THE lector SHALL ejecutar, antes de abrir el PDF con pdf.js, un **prefiltro** con `pdf-lib` (`PDFDocument.load(buf, { updateMetadata: false, throwOnInvalidObject: false })`) que (D14, Proposed):
1. Lea `Width` y `Height` de **todos** los XObject de imagen del PDF, se pinten o no y por la vía que sea (`bare`, `gs`, `fill`, `two_cm`, `clip`, formularios, máscaras, imágenes en línea no incluidas: estas últimas siguen cubiertas por `maxImageSize` y el recuento de REQ-011-03.6). Cualquier imagen de más de 4 Mpx → `unreadable/limit`.
2. Infle cada stream de contenido con `zlib.inflateSync(buf, { maxOutputLength })` y sume; excluye imágenes, fuentes (`Length1`) y, tras calibrar en T10, perfiles ICC y `XRef`/`ObjStm`. Un total de más de 1 MB inflado → `unreadable/limit` (cifra Proposed; Verified que `ERR_BUFFER_TOO_LARGE` se lanza antes de reservar la memoria, con un stream de 50 MB).
3. Trate un filtro que no sea Flate (en streams no imagen), un PDF cifrado o un fallo de carga como `unreadable/unsupported_pdf`, nunca `absent`.
- Regla: lo que el prefiltro no pudo medir cuenta como no examinado.
- CA: los fixtures `huge`, `bare`, `gs`, `fill`, `two_cm`, `clip`, `a4k`, `a12k` (imagen de más de 4 Mpx) → `unreadable/limit`; `v300000` y `v100000` (vectorial) → `unreadable/limit`; `v50000`, `normalQR`, `logo` y `empty` pasan.
- CA: el prefiltro tarda < 50 ms y < 100 MB de RSS en los PDFs sintéticos (medido 4–11 ms y 58–65 MB).
- Unknown (T10): cómo se comporta con PDFs reales (ICC, fuentes embebidas, `ObjStm`), con un `ObjStm` hostil y con el cifrado; el tope de 1 MB se calibra allí. Falsos positivos posibles: dan `unreadable` (aviso), nunca `absent`.
- Verified: el prefiltro **no** acota todo (un PDF de 10 MB sigue siendo cargado por `pdf-lib`): por eso se ejecuta dentro del aislamiento de REQ-011-44.

### 5.2 Parser y validación estricta
**REQ-011-05.** THE parser SHALL aceptar solo un texto que empiece por `SPC`, línea 2 `0200` y línea 3 `1`; separadores `CRLF` o `LF`.
- CA: `SPC\r\n0100…`, `spc…` y cabeceras con espacios se rechazan con causas distintas (`version`, `header`).

**REQ-011-06.** THE parser SHALL ser **estricto** en IBAN, importe, moneda, tipo de referencia, referencia, cabecera y `Trailer`, y **tolerante** en texto libre (nombre, calle, localidad, información adicional): ahí solo rechaza controles C0/C1 (salvo el separador), marcadores bidireccionales U+202A–202E y U+2066–2069, y espacios de ancho cero.
- CA: un acreedor «Müller–Meier» o con `’` o `€` se lee y se cruza; uno con U+202E o `\u0000` da `invalid/charset`.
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
- Pendiente de T1 (Unknown): `0.00`. Fuera de los tests TDD hasta que T1 lo decida.

**REQ-011-11.** THE parser SHALL validar la referencia según su tipo: QRR (27 dígitos y control módulo 10 recursivo), SCOR (`RF`, mod 97, ≤ 25 caracteres), NON (vacía).
- CA: `210000000003139471430009017` y `RF18539007547034` son válidas (Verified, spike S7); cambiar un dígito las invalida.

**REQ-011-12.** THE parser SHALL ignorar sin guardar los datos del deudor, la información adicional, la de contabilidad y los pagos alternativos.
- CA: el objeto devuelto y lo persistido no contienen esos campos (constitución §5.1).

### 5.3 Estados del lector
Estados: `skipped`, `absent`, `read`, `invalid`, `unreadable`, `multiple`. Causas: `skipped` → `simulated`; `invalid` → `header`, `version`, `charset`, `size`, `structure`, `iban`, `amount`, `currency`, `reference`, `address_type`; `unreadable` → `limit`, `unsupported_image`, `unsupported_pdf`, `vector_suspected`, `not_decoded`, `reader_error`, `retry_skipped`. `stored_invalid` no es un estado guardado: lo calcula la validación al leer un `qr_bill` que no cumple su esquema (REQ-011-26) y se trata como `unreadable` (REQ-011-43).

**REQ-011-13.** THE lector SHALL devolver `absent` **solo si** se cumplen todas: el PDF se abrió; el prefiltro (REQ-011-46) no marcó nada; se recorrieron todas las páginas (≤ 20); no hubo imágenes no soportadas, candidatas no examinadas, reescalados sin decodificar ni límite alcanzado; no hubo `vector_suspected` (REQ-011-45); no hubo excepción ni `retry_skipped`; y ningún QR `SPC` se decodificó. «Absent» significa «ningún SPC decodificado en lo examinado y nada quedó sin examinar» (N5).
- CA: las 10 facturas actuales de `tests/eval/` (sin QR) dan `absent` y el mismo `auto_approvable` y las mismas reglas anteriores.
- CA: cualquier candidato no examinado da `unreadable`, **con o sin** encabezados de pago en el texto.
- CA: un PDF escaneado cuya imagen de página supera 4 Mpx (p. ej. 8,7 Mpx a 300 ppp) da `unreadable/limit`, no `absent` (más honesto que antes, R7).
- Límite conocido (R9): una imagen cuadrada dentro de límites que jsQR no decodifica (girada, bajo contraste, JPEG degradado) y un QR vectorial por debajo del umbral de REQ-011-45 sin encabezados pueden dar `absent`.

**REQ-011-14.** IF el texto del PDF contiene a la vez un encabezado de sección de pago y uno de recibo de la QR-factura («Zahlteil/Empfangsschein», «Section paiement/Récépissé», «Sezione pagamento/Ricevuta», «Payment part/Receipt») y no se decodificó ningún QR `SPC`, THEN el estado SHALL ser `unreadable` (causa `not_decoded` si no hay otra más específica). El texto lo obtiene el propio lector con `getTextContent` en la misma apertura del PDF y bajo el mismo presupuesto de REQ-011-03.
- CA: un PDF escaneado sin capa de texto no activa esta señal.
- CA: el texto leído no se registra ni se guarda.

**REQ-011-15.** WHEN se encuentran dos o más candidatos `SPC` con payloads distintos —válidos o no—, THE lector SHALL devolver `multiple`, no elegir ninguno y `qr_payload` SHALL ser `fail` (D7).
- CA: un `SPC` válido más otro inválido → `multiple`. Idénticos (mismo QR en varias páginas) → se tratan como uno.

**REQ-011-16.** WHEN se decodifica un QR que no empieza por `SPC`, THE lector SHALL ignorarlo sin guardarlo ni registrarlo; no cuenta como candidato omitido.
- CA: PDF con un QR de URL y nada más (sin encabezados de pago) → `absent`. Con encabezados de pago y sin `SPC` → `unreadable/not_decoded` (REQ-011-14 manda).

**REQ-011-17.** IF un QR empieza por `SPC` pero incumple REQ-011-05 a REQ-011-11, THEN el estado SHALL ser `invalid` con una causa de la lista; el payload crudo no se guarda, no se registra y no se muestra.
- CA: para cada causa de `invalid` hay un fixture o caso de tabla; el objeto resultante no contiene ninguna subcadena del payload; ningún `console.*` la registra (test con espía).

**REQ-011-18.** IF un campo de texto válido contiene HTML, comillas, `javascript:` o fórmulas (`=HYPERLINK(...)`), THEN THE sistema SHALL tratarlo como texto: escapado en pantalla y neutralizado en cualquier exportación (REQ-B5-10); el parser nunca construye SQL ni HTML con él.
- CA: el nombre `=cmd|' /C calc'!A0` se guarda tal cual y se renderiza como texto (test de pantalla); `lib/export/csv.ts` lo neutraliza con su función existente (test); el parser no importa ningún módulo de base de datos ni de render (test de importaciones).

**REQ-011-41.** THE precedencia entre estados SHALL ser `multiple` > `invalid` > `unreadable` > `read` > `absent`; `skipped` se decide antes de leer.
- CA: un `read` más una candidata no examinada → `unreadable` (no se confía en un QR cuando otro posible quedó sin leer).
- CA: test de tabla con todas las combinaciones de dos candidatos.

**REQ-011-42.** THE esquema Zod de `qr_bill` SHALL ser una unión discriminada por `status`, `z.strictObject`, con versión de lector:
- Todos: `{ v: 1, status, reader: "qr-bill-1" }`.
- `read`: `data` = `{ iban, ref_type, reference | null, amount | null, currency, creditor_name (≤ 70), creditor_country }`.
- `invalid` / `unreadable` / `skipped`: `cause` de la lista de §5.3. `absent`: sin `data` ni `cause`.
- CA: lo que no cumple el esquema no se guarda; el valor leído de la base se vuelve a validar al usar (REQ-011-26).

**REQ-011-45.** THE lector SHALL marcar `unreadable/vector_suspected` una página cuyo **tamaño total de datos de ruta** (suma de la longitud de los `Float32Array` de datos de los operadores `constructPath` de relleno, `args[1]`) alcance **10 000 valores** (umbral Proposed, ≈ 770 módulos a ≈ 13 valores por módulo; se calibra en T10 con los fixtures 18, 19, 23, `batched` y `svgpath`). *(T-2)*
- Motivo: pdf.js agrupa todos los rectángulos de un mismo relleno en **un** `constructPath`; el recuento de operadores da 1 para un QR dibujado por lotes o con un trazado único (Verified por la 3.ª pasada con `vec2.mjs` y `vec3.mjs`: 19 500 valores para 1 500 módulos). Se cuenta el tamaño de los datos, no los operadores.
- CA: los fixtures 18 (vectorial con encabezados), 19 (sin encabezados), `batched` (rectángulos por lotes) y `svgpath` (trazado único) dan `unreadable/vector_suspected`.
- CA: el fixture 23 (logo vectorial grande, sin QR) mide la tasa de falsos avisos; si supera la que acepte Vidal, se sube el umbral o se pasa a D4(b) (R11).
- CA: un QR vectorial por debajo del umbral y sin encabezados puede dar `absent` (R9); el resultado esperado de cada fixture está en §6.1.
- Unknown: cómo representan los generadores reales el QR.

### 5.4 Reglas de validación nuevas
Seis reglas añadidas a `RULE_CODES`. Todas devuelven código, estado y **campo**, nunca valores (REQ-B4-06).

| Código | Qué comprueba | `ok` | `warn` | `fail` |
|---|---|---|---|---|
| `qr_payload` | Estado del lector | `absent`, `read`, `skipped` | `invalid`, `unreadable`, `stored_invalid` | `multiple` |
| `qr_iban_match` | IBAN del QR vs `iban` | Iguales (sin espacios, mayúsculas) | `iban` es null | Distintos |
| `qr_amount_match` | Importe del QR vs `total_amount` | Iguales al céntimo, o importe abierto | `total_amount` es null | Distintos |
| `qr_currency_match` | Moneda del QR vs `currency` | Iguales | `currency` es null | Distintas |
| `qr_reference` | Referencia válida y coherente con el tipo de IBAN | Válida | — | Control erróneo, o QR-IBAN sin `QRR`, o IBAN normal con `QRR` |
| `qr_creditor_match` | Nombre del acreedor vs `supplier_name` | Se contienen tras normalizar | `supplier_name` es null o no se parecen | — |

**REQ-011-43.** THE tabla estado × regla SHALL ser: las cinco reglas de cruce se calculan **solo** cuando el estado es `read`; en `skipped`, `absent`, `invalid`, `unreadable`, `multiple` y `stored_invalid` valen `ok` y es `qr_payload` quien avisa o falla.
- CA: test de tabla completo, 7 estados × 6 reglas (42 combinaciones), incluida la fila `stored_invalid` (`qr_payload` en `warn`).
- **Estado explícito «no evaluada» (T-6):** un `ok` de una regla de cruce en un estado distinto de `read` significa «no evaluada», no «comprobada». No se persiste ningún estado nuevo (el esquema sigue `ok`/`warn`/`fail`, `lib/validation/schema.ts:34`): la pantalla lo **deriva** del estado de `qr_bill` (REQ-011-33).

**REQ-011-19.** THE validación SHALL ampliar `RULE_CODES` con las seis reglas y SHALL leer **por versión** de `schema_version`, cada una con su recuento de reglas (no con `RULE_CODES.length`). El número de versión que escribe esta spec y el recuento exacto dependen de **cuál de las specs 010 o 011 aterriza primero** (D13): la spec 010 (REQ-010-11) escribe v2 con 13 reglas; con ese orden esta spec escribiría v3 con 19 reglas (13 + 6). La spec 011 ya **no** propone «v2 con 17»; la spec 010 (REQ-010-11, D15) lo recoge solo como escenario condicional («si la 011 aterrizara antes») y propone el mismo orden que esta spec.
- CA: los documentos guardados con cualquier versión anterior se siguen leyendo; `revision/page.tsx:40` y `[docId]/page.tsx:75` (`validationResult.safeParse`) muestran todas las versiones (test de pantalla, R10).
- CA: `tests/rls/*` y `tests/unit/validation-step.test.ts` (fijan `schema_version: 1`) siguen en verde.
- CA: el doble de Supabase de e2e (`tests/e2e/stub/fixtures.mts:26-27`, copia de `RULE_CODES`) y `tests/e2e/datos.spec.ts:13` (exige igualdad con el real) se actualizan en la misma tarea (T5) para que Playwright siga en verde.

**REQ-011-20.** `qr_iban_match` compara tras normalizar y marca `iban`.
- CA: texto `CH58 0079 1123 0008 8901 2` y QR `CH5800791123000889012` → `ok`; distinto → `fail` en `iban`.

**REQ-011-21.** `qr_amount_match` exige igualdad al céntimo (sin la tolerancia de 0,05 de spec 004 D1) y marca `total_amount`.
- CA: QR `1081.00` y total `1081.05` → `fail`. Una factura con pago parcial dará `fail` y se confirma con motivo (REQ-B5-04; R6).

**REQ-011-22.** `qr_currency_match` marca `currency`.
- CA: QR `EUR` y campo `CHF` → `fail` en `currency`; iguales → `ok`; campo null → `warn`.

**REQ-011-23.** `qr_reference` aplica: QR-IBAN (IID 30000–31999, `isQrIban`) exige `QRR`; un IBAN normal no admite `QRR`.
- CA: QR-IBAN con `NON` → `fail`; IBAN normal con `QRR` → `fail`. Matriz Unknown contra la norma (la confirma el implementador citado, no SIX).

**REQ-011-24.** `qr_creditor_match` normaliza (minúsculas, **transliteración alemana ä→ae, ö→oe, ü→ue antes** de quitar tildes, sin signos, sin formas jurídicas AG, GmbH, SA, Sàrl, Sagl) y acepta que uno contenga al otro o que compartan la mitad de sus palabras (Proposed).
- CA: `Müller AG` y `Mueller AG` coinciden; `Muster AG` y `Otra Firma GmbH` → `warn`. Nunca `fail`.

**REQ-011-25.** THE resultado de validación SHALL contener solo código, estado y campo, nunca valores del QR.
- CA: test que serializa el resultado y comprueba que no contiene cadena alguna del payload.

**REQ-011-26.** WHEN una persona corrige campos (REQ-B5-03) o se recalcula la validación por cualquier causa, THE app SHALL leer `qr_bill` **siempre** de `documents.extracted`, nunca de `reviewed ?? extracted`, porque `reviewed` pasa por `invoiceExtraction.parse` y pierde las claves meta (`lib/review/corrections.ts:62-103`).
- CA: con `reviewed` ya existente, corregir `total_amount` y recalcular mantiene el `fail` de `qr_iban_match`.
- CA: `qr_bill` ausente en `extracted` se trata como `absent` (documentos anteriores a esta spec; Verified por QA que es el único caso en que falta salvo bug); presente pero inválido según su esquema → `qr_payload` en `warn` (`stored_invalid`), nunca `ok`.

**REQ-011-27.** `iban_changed` y `duplicate` no leen el QR; `iban_qr` no cambia salvo D6.
- CA: la tabla de la spec 004 pasa sin cambios con `absent`.
- Interacción: IBAN impreso = último IBAN del proveedor y QR distinto → `iban_changed` `ok`, `qr_iban_match` `fail`.

**REQ-011-28.** WHERE D6 = «sí», IF el estado es `read`, `qr_iban_match` es `ok`, el IBAN es QR-IBAN y la referencia es `QRR` válida, THEN `iban_qr` SHALL ser `ok`.
- CA: con D6 = «no», `iban_qr` sigue en `warn`. Aprobar D6 exige una enmienda de ADR-0010 (decisión 4) además de esta spec (tarea **T13**).

**REQ-011-29.** THE sistema SHALL NOT escribir ni cambiar ningún campo extraído a partir del QR. La acción «Usar valor del QR» SHALL ser una Server Action que **lee el valor en el servidor** de `extracted.qr_bill` (nunca lo recibe del cliente) y lo aplica por el flujo de corrección de REQ-B5-03, con confianza 1 y la auditoría de siempre.
- CA: tras leer un QR, `extracted.iban`, `total_amount`, `currency` y `supplier_name` son idénticos a los del proveedor.
- CA: un rol sin permiso de corregir recibe 403 y no cambia nada; un cliente que envía otro valor es ignorado.
- CA: queda en `audit_log` el nombre del campo, nunca el valor.

### 5.5 Almacenamiento
**REQ-011-30.** THE sistema SHALL guardar el resumen del QR (esquema de REQ-011-42) en la clave meta `qr_bill` de `documents.extracted`, sin migración (D2).
- CA: `save_extraction` solo exige un objeto jsonb en sus dos sobrecargas; la vigente es la de 6 parámetros (`20261120180000_extraction_diagnostic.sql:29-39`; la de 5 parámetros, `20261106200802_ai_extraction.sql:72`, sigue existiendo).
- CA: `lib/server/validation.ts:23` y `lib/review/corrections.ts:45` añaden `qr_bill` a `META_KEYS` (copia duplicada, Implemented) con un test de sincronía.
- CA: `invoiceExtraction` (`strictObject`) no cambia.

**REQ-011-31.** THE resumen SHALL seguir la retención del documento: la purga que pone `extracted = null` (`20261112120000_retention_purge.sql:144-146`) lo borra. La referencia no se copia a `supplier_last_iban`, `audit_log` ni logs, y ADR-0005 añade una línea que lo documenta (T13).
- CA: test de purga ampliado: tras purgar, `extracted` es null y no queda rastro.
- CA: ningún `console.*` del lector contiene payload, IBAN, importe, referencia, nombre ni texto del PDF; solo `{ executionId, code }`.
- Nota nDSG: el nombre del acreedor puede ser una persona física (autónomo); mismo régimen que `supplier_name` hoy. Guardar la referencia solo por si algún día la usa pain.001 es una minimización discutible: queda en D5 como decisión de Vidal.

**REQ-011-32.** THE acceso al resumen SHALL heredar la RLS forzada de `documents`.
- CA: test RLS (permitir y denegar) que lee `extracted->qr_bill` con un miembro y con un usuario de otro espacio.

### 5.6 Interfaz de revisión
**REQ-011-33.** WHEN alguien abre un documento con alguna regla `qr_*` distinta de `ok`, THE app SHALL mostrar junto a la regla el valor del campo y el valor del QR (solo en pantalla, bajo RLS), el motivo en lenguaje claro y, si el campo es editable, «Usar valor del QR».
- CA: textos en DE, EN y ES (`messages/*.json`), exigidos por el test de mensajes.
- CA (T-6): solo se muestran las reglas `qr_*` distintas de `ok`; **nunca** se muestra una regla de cruce `qr_*` en `ok` como «comprobada» si el estado del QR no es `read`: se muestra «No evaluada» (estado derivado) o nada.
- Textos propuestos (ES): `qr_iban_match.fail`: «El IBAN del texto no coincide con el del código QR de pago. Confírmalo con el proveedor antes de aprobar.»; `qr_amount_match.fail`: «El importe del código QR no coincide con el total de la factura.»; `qr_currency_match.fail`: «La moneda del código QR no coincide con la de la factura.»; `qr_reference.fail`: «La referencia de pago del código QR no es válida o no corresponde al tipo de IBAN.»; `qr_creditor_match.warn`: «El nombre del acreedor del código QR no se parece al del proveedor.»; `qr_payload.warn`: «No se pudo comprobar el código QR de pago de esta factura. Compara el IBAN y el importe con el PDF.»; `qr_payload.fail`: «La factura contiene varios códigos QR de pago distintos. No se ha elegido ninguno.» DE/EN los redacta `ui` y los revisa una persona de habla alemana antes de la demo (como PR #53).

**REQ-011-34.** THE pantalla SHALL mostrar los valores del QR como texto escapado por React, sin `dangerouslySetInnerHTML`, truncados a la longitud máxima del campo.
- CA: test que renderiza `creditor_name = "<img src=x onerror=alert(1)>"` y comprueba que el DOM contiene texto, no un elemento; test de ausencia de `dangerouslySetInnerHTML` en los archivos nuevos; un nombre de 70 caracteres no rompe el diseño a 360 px.

**REQ-011-35.** THE pantalla SHALL ser usable con teclado y lector de pantalla: estado de cada regla con texto (no solo color), «Usar valor del QR» como botón con nombre accesible que incluye el campo, contraste AA y sin desplazamiento horizontal a 1280 px ni a 360 px.
- CA: e2e con teclado (Tab hasta el botón, Intro lo activa); el nombre accesible del botón contiene el nombre del campo (consulta por rol y nombre); `tests/unit/theme.test.ts` sin regresión; comprobación de ancho a 1280 y 360 px sin `scrollWidth > clientWidth`.

### 5.7 Proveedores y entrada
**REQ-011-36.** THE proveedor `simulated` SHALL no producir cruces: estado `skipped/simulated`; el aviso «Datos simulados» sigue visible.
- CA: con `simulated`, `qr_bill.status = skipped` y las seis reglas `qr_*` son `ok`.

**REQ-011-37.** THE proveedor `local` SHALL seguir sin OCR ni lectura de texto desde imágenes; el lector es un módulo aparte.
- CA: `extractFromLines` y `pdfTextLines` no cambian (los tests actuales de `local` pasan sin modificar).

**REQ-011-38.** WHERE el proveedor es externo, THE lector SHALL seguir en servidor propio sin enviar el PDF ni el QR a terceros; el consentimiento nDSG no cambia.
- CA: test con un `fetch` espía: el lector no hace ninguna petición de red.

### 5.8 Seguridad
**REQ-011-39.** THE lector SHALL tratar el PDF como no fiable y abrirlo solo con opciones que existen en `pdfjs-dist@6.5.438`: `maxImageSize`, `useSystemFonts: false`, `disableFontFace: true`, `verbosity: 0`, sin `enableScripting` (por defecto, desactivado); sin cargar recursos externos y sin escribir a disco. (`isEvalSupported` no existe: Verified, 0 coincidencias.)
- CA (comportamiento, no de existencia de opciones): el fixture 12000×12000 no se decodifica (pico de memoria por debajo del tope fijado en T10, medido con un arnés aparte del test unitario) y el fixture con JavaScript embebido (`/OpenAction` + `/JS`) no ejecuta nada ni escribe a disco ni abre red (test con espía de `fetch` y de `fs`).

**REQ-011-40.** THE decodificación SHALL ocurrir solo en el paso `extract` con el token de servicio existente; sin rutas públicas ni parámetros nuevos.
- CA: `git diff` de `app/api/**` no añade ninguna ruta; el test existente de autenticación del paso `extract` (sin token → 401) sigue en verde; no se añade ningún parámetro de entrada al contrato de `/api/steps/extract`.

## 6. Validación y pruebas

### 6.1 Fixtures sintéticos (Proposed)
- **Generador:** ampliar `scripts/build-eval-fixtures.mts` con un campo opcional `qrBill` por caso. Dependencia de desarrollo `qrcode` (MIT, `devDependencies`) para los módulos; el PDF se escribe a mano con la imagen como XObject (RGB sin comprimir o Flate con `node:zlib`; gris 1 bit; `ImageMask`; imagen en línea) o con rectángulos `re f` para el vectorial. Determinista.
- **Casos, con el resultado esperado declarado, datos inventados («Muster AG», IBAN de ejemplo):**
  1. Coincidente, IBAN normal con `SCOR` → `read`, reglas `ok`. 2. QR-IBAN con `QRR` → `read`. 3. IBAN distinto → `qr_iban_match` `fail`. 4. Importe distinto → `fail`. 5. Moneda distinta → `fail`. 6. `QRR` con control erróneo → `invalid/reference`. 7. QR-IBAN con `NON` → `qr_reference` `fail`. 8. Importe abierto → `read`. 9. Sin QR (los 10 actuales) → `absent`. 10. QR de URL → `absent`. 11. Dos `SPC` distintos → `multiple`. 12. Mismo QR en dos páginas → `read`. 13. `SPC` válido + `SPC` inválido → `multiple`. 14. Cabecera `0100` → `invalid/version`; con U+202E → `invalid/charset`. 15. Payload de 4.000 caracteres → `invalid/size`. 16. Nombre `=HYPERLINK(...)` → `read`, texto neutralizado. 17. Acreedor «Müller–Meier» con `’` → `read`. 18. QR vectorial con encabezados → `unreadable/vector_suspected`. 19. QR vectorial **sin** encabezados → `unreadable/vector_suspected` (si el tamaño de datos de ruta supera el umbral; si no, `absent`, R9). 20. QR como imagen de 90×90 (no candidata) → `absent`; imagen de 5000×5000 como único contenido → `unreadable/limit`, **en seis variantes de pintado**: `q cm Do Q`, `bare` (sin `q`), `gs`, `fill`, `two_cm` y `clip`; y un `q cm Q` vacío sin imágenes grandes → sin aviso. 21. **Bomba de imagen:** 4000×4000 (47 KB) y 12000×12000 (420 KB) → `unreadable/limit` en < 1 s. 22. QR en página 21 → `unreadable/limit`; «Zahlteil» sin QR decodificable → `unreadable/not_decoded`. 23. Logo vectorial grande sin QR (calibra el umbral). 24. **Ruido** 2000×2000 y **damero** 2000×2000 (peor caso de jsQR) → `unreadable/limit` en el tiempo fijado. 25. **Vectorial denso:** 50 000, 100 000 y 300 000 `re` en Flate (≈ 117, 231 y 687 KB) → 50 000 pasa el prefiltro (832 KB inflados); 100 000 y 300 000 → `unreadable/limit`; sin 500 (la memoria se mide con arnés). **Vectorial por lotes** (`batched`) y **trazado único** (`svgpath`) → `unreadable/vector_suspected`. QR de 3 px/módulo en una imagen de 2000×2000 → `unreadable/not_decoded`. 26. JPX y JBIG2 → `unreadable/unsupported_image` (comportamiento Unknown hasta T6). 27. PDF con `/OpenAction` + `/JS`. 28. Uno por formato de REQ-011-02 y uno con cruz suiza dibujada.
- Los 10 PDFs actuales no cambian.

### 6.2 TDD
Parser (tabla) → tabla estado × regla (7×6) → reglas (`tests/validation`) → lector con fixtures → `runExtraction` con lector inyectado (patrón `ExtractionDeps`), incluido `attempt = 2` → RLS y purga → mensajes DE/EN/ES → pantalla con todas las versiones del esquema → e2e. Cada requisito tiene un test que falla antes del código. Las mediciones de memoria y tiempo se hacen con un arnés aparte (no dentro de vitest, poco fiable). `eval:extraction` y los 10 PDFs generados a mano no representan PDFs de Word, LibreOffice o bancos; esa calibración es T10 con PDFs reales anonimizados que aporte Vidal (Pending). `eval:extraction` añade: cero lecturas inventadas y cero `absent` con candidatos no examinados.

### 6.3 Criterio de «terminado»
CA cumplidos y evidencia en `docs/qa/`: `npm test`, `npm run test:rls`, `npm run eval:extraction`, tamaño de bundle, tiempo y memoria del lector en un despliegue Preview (**Pending**, requiere permiso de Vidal).

## 7. Compatibilidad
| Documento | Compatibilidad |
|---|---|
| ADR-0012 (proveedor `local`, sin pago) | Compatible; sin migración (D2) |
| ADR-0014 (planes gratuitos) | Compatible; Unknown si caben tiempo y memoria en Hobby hasta T2/T10 |
| ADR-0010 / spec 004 D4 (`iban_qr` = aviso) | D6 propone cambiarlo: exige enmienda del ADR (T13) |
| ADR-0008 (worker sin credenciales, cola, 4 intentos) | Compatible: no se toca el worker; el lector solo corre en el intento 1 (REQ-011-44) |
| ADR-0005 (retención) | Compatible; su tabla no menciona `qr_bill`: línea añadida en T13 |
| Constitución §4.1, §4.2, §5.1, §5.4 | Compatible (REQ-011-29, 12, 31) |
| **Spec 010 (IVA mixto)** | **Conflicto a coordinar (N4, D13).** REQ-010-11 escribe `VALIDATION_SCHEMA_VERSION = 2` con 13 reglas y una unión v1\|v2; esta spec añadía otra v2 con 17. Ambas tocan `lib/validation/schema.ts`, `RULE_CODES`, `lib/server/validation.ts`, `lib/review/corrections.ts`, `tests/e2e/stub/fixtures.mts` y `tests/e2e/datos.spec.ts`. Es decisión de coordinación, no se resuelve en esta spec |
| Spec 013 (OCR) | Coherente: adopta la imagen embebida sin canvas; su fixture con QR depende de esta spec |

## 8. Cambios de base de datos
- **Recomendado (D2):** ninguno. `qr_bill` es clave meta de `extracted`; RLS forzada de `documents`, purga (`retention_purge.sql:144-146`) y `save_extraction` ya lo cubren (Verified por QA).
- **Alternativa descartada:** columna `documents.qr_bill jsonb` + `save_qr_bill` solo para `service_role` + tests RLS. Además exigiría reemplazar la función de purga con `create or replace`, que **no es una migración solo aditiva**: modifica una función crítica. ADR-0012 §2 reserva el OK expreso de Vidal para «borrar o modificar de forma destructiva» y la constitución §3.5 trata del borrado de objetos; si `create or replace` de una función crítica cuenta como destructivo es una **decisión de Vidal**, no de esta spec. Con D2 nada de esto se toca.

## 9. Decisiones de Vidal
Columna «Decisión» = **Propuesta** hasta aprobación.

| # | Pregunta | Decisión (Propuesta) | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Dónde y con qué se lee? | **Servidor, paso `extract`, imágenes embebidas con `pdfjs-dist` + `jsqr` (A1)**, `jsqr` como dependencia de producción (Apache-2.0, 360 KB) | Worker (C): rompe ADR-0008 §1; navegador (D): no cubre webhook ni email |
| D2 | ¿Dónde se guarda el resumen? | **Clave meta `qr_bill` en `documents.extracted`**, sin migración | Columna propia + función + cambio de la purga (§8) |
| D3 | ¿Gravedad de discrepancias? | **`fail`** en IBAN, importe, moneda y referencia (se aprueba con motivo); **`warn`** en el nombre del acreedor | Todo `warn`: un IBAN distinto en el QR es la señal de fraude más fuerte |
| D4 | ¿QR vectorial y rasterizador? | **(a) Solo imágenes (A1) en la primera entrega**; `unreadable/vector_suspected` visible; T6/T10 miden la frecuencia; si es habitual, **A3** (JS puro) y luego **A4** | **Rasterizador WASM `@hyzyla/pdfium` desde el principio** (MIT, 14 MB, cubre vectorial y puede acotar memoria dentro del WASM; no medido, otro motor de PDF); **`@napi-rs/canvas`** (ya en el lock como opcional, binario nativo de 35 MB) |
| D5 | ¿Se guarda la referencia? | **Sí, dentro de `qr_bill`**; nunca en `validation`, `audit_log`, logs, `supplier_last_iban` ni CSV | No guardarla (minimización estricta): pain.001 (S015) tendría que releer el PDF |
| D6 | ¿`iban_qr` pasa a `ok` con `QRR` válida e IBAN confirmado? | **Sí**, con enmienda de ADR-0010 | Dejar el aviso: ruido constante en facturas QR correctas |
| D7 | ¿Varios QR de pago distintos? | **`fail`, sin elegir** | `warn` cruzando con el primero |
| D8 | ¿Dependencia de desarrollo para fixtures? | **`qrcode` (MIT) en `devDependencies`** | Codificador QR propio |
| D9 | ¿Dirección `K` (combinada)? | **Leerla con esquema propio** (vigencia Unknown, T1) | Rechazarla como `invalid/address_type`: falsos avisos con facturas antiguas |
| D10 | ¿Presupuesto de recursos del lector? | **10 MB de PDF; 20 páginas; 40 imágenes; imágenes ≤ 4 Mpx (prefiltro `pdf-lib` + `maxImageSize` 4 Mpx); 1 MB inflado de streams de contenido; jsQR sobre candidatas de hasta 1 Mpx (las mayores se reescalan una vez y, si no decodifican, `unreadable/not_decoded`), ≤ 4 candidatas y ≤ 2 Mpx totales (1 Mpx sin aislamiento); 300 000 operadores; reloj de 3 s entre candidatas y 5 s por documento con `terminate()`.** Peor caso medido sin aislamiento: **≈ 6 s** (3 s de presupuesto + una candidata de 1 Mpx ≈ 2,5–2,9 s; dos candidatas = 5,2 s medidos), no 3 s. Memoria: ≈ 185 MB medidos a 832 KB inflados (≈ 230 MB extrapolado a 1 MB, Proposed); ≈ 432 MB si no hubiera tope (687 KB, 300 000 operadores). Todas Proposed hasta calibrar con PDFs reales (T10) | Cifras sin medir («≈ 0,05 s/Mpx», «3 s», 300 MB, 415 MB): la medición las desmiente |
| D11 | ¿Aislar el lector en `worker_threads` con `resourceLimits` y `terminate()`? | **Sí si T2/T10 confirman que funciona en Hobby y que `resourceLimits` acota la memoria real**; y siempre **leer solo en el intento 1** (REQ-011-44) | Sin aislamiento y reintentando como transitorio: un PDF hostil repite el OOM en los 4 intentos (ADR-0008) |
| D12 | ¿`invalid` y `unreadable` dan `warn` o `fail`? | **`warn`**, destacado en pantalla y sin bloquear la aprobación: quien controla el PDF puede evadir el cruce de todas formas dibujando el QR de modo que no se lea (R13) | `fail` para un `SPC` reconocible pero inválido: más fricción, y el atacante pasa a usar un QR no reconocible |
| D13 | ¿Cómo se coordinan los esquemas de validación de las specs 010 y 011? | **010 aterriza primero (v2 = 13 reglas); 011 escribe v3 = 19 reglas; un único esquema de lectura por versión con su propio recuento** | Dos «v2» divergentes (13 y 17): un resultado de una no pasaría el lector de la otra. O fusionar en una sola v2 de 19: acopla dos entregas. **Decisión de coordinación de Vidal** |

| D14 | ¿Se añade `pdf-lib` como **dependencia de producción** para el prefiltro de REQ-011-46? | **Propuesta: sí.** MIT, 1.17.1, 19,5 MB desempaquetados (`npm view pdf-lib license dist.unpackedSize`), JS puro, dependencias `pako`, `tslib`, `@pdf-lib/standard-fonts`, `@pdf-lib/upng`. **Mantenimiento: la última publicación en npm es de 2022-05-12 (`npm view pdf-lib time.modified`), sin versiones nuevas desde entonces: riesgo de seguridad y de PDFs modernos Unknown.** Medido en el sandbox: 4–11 ms y ≈ 60 MB de RSS en los PDFs sintéticos. Nota: ya estaba instalado en el scratchpad para fixtures, pero **no** está en `package.json` | **(a) Rasterizar con `@hyzyla/pdfium` (WASM, MIT, 14 MB):** cubriría imagen y vectorial y puede acotar memoria dentro del WASM, pero es otro motor de PDF, no medido y más pesado. **(b) Mantener solo el «hueco» `save, transform, restore`:** evadible (Verified: `bare`, `gs`, `fill`, `two_cm`, `clip`) y con falso positivo (`q cm Q` vacío). **(c) Parser PDF propio mínimo:** código de seguridad propio sin ventaja clara. Ninguna se decide aquí |

**Pregunta abierta, sin propuesta (Vidal decide):** Q1 · `AGENTS.md:10` («Nunca … apliques migraciones en remoto sin petición explícita de Vidal») contradice el ADR-0012 §2 («aditivas sin preguntar»). Esta spec no necesita migración con D2, pero afecta al resto de las specs de Fase A y B.

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Migraciones en remoto | `AGENTS.md:10`, regla 5: nunca sin petición explícita de Vidal | ADR-0012 §2: aditivas sin preguntar, informando después. **Sí hay contradicción** | Q1 (no se resuelve aquí) |
| Función de purga | Alternativa de D2 la describía como aditiva | `create or replace` de una función crítica no lo es; si es «destructivo» lo decide Vidal | §8 |
| Versión del esquema de validación | Spec 010 REQ-010-11: v2 con 13 reglas | Spec 011 (propuesta actual): v3 con 19 (13 + 6). La spec 010 ya recoge ese caso como escenario condicional y propone el mismo orden (`010/spec.md:265`, `010/plan.md:61`, D15) | D13 (no se resuelve aquí) |
| Copia de `RULE_CODES` en e2e | `tests/e2e/stub/fixtures.mts:26-27` | `tests/e2e/datos.spec.ts:13` exige igualdad con el real | REQ-011-19, T5 |
| Límite de función | Encargo: 1024 MB y 250 MB | `vercel.json` no fija memoria ni duración; los 250 MB están en la documentación; Hobby sin confirmar | T2 |
| Worker | Encargo: decodificar en el worker | ADR-0008 §1: sin credenciales; el worker no descarga PDFs | D1 |
| `iban_qr` | Spec 004 D4: aviso «requiere referencia QR» | Con QR leído la referencia ya se conoce | D6 |
| `META_KEYS` | `lib/server/validation.ts:23` | `lib/review/corrections.ts:45`: copia duplicada | REQ-011-30 |
| `@napi-rs/canvas` | Estudio v1: coste nuevo de 35 MB | Ya en `package-lock.json` (1.1.1, `"optional": true`, l.595) como opcional de `pdfjs-dist` | Estudio, D4 |
| `maxImageSize` y el «hueco» | 2.ª revisión: la imagen omitida deja `save, transform, restore` | Solo con `q cm Do Q` pelado; con `gs`, color, 2.º `cm`, `clip` o sin `q` no deja rastro, y `q cm Q` vacío da un falso hueco (3.ª pasada, Verified) | REQ-011-03, 46; D14 |
| Ámbitos de `AGENTS.md` | Tabla de ámbitos | Esta spec toca `scripts/`, `package.json`, `next.config.ts`, `lib/review/`, `messages/`, `docs/qa/` y acciones en `app/(app)/**`, que no figuran o figuran en otro agente. **No se decide aquí**: lista en `plan.md` para que Vidal reasigne o acepte | `plan.md` |

## 10. Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | Tiempo, memoria y bundle de `jsqr` + pdf.js en Vercel Hobby | Unknown | T2 (límites) y T10 (Preview); fijar `maxDuration` de `extract` |
| R2 | Campos y límites del Swiss QR de memoria o de fuente secundaria | Unknown | T1: Vidal aporta la guía o permite `www.six-group.com` |
| R3 | QR vectorial habitual en generadores reales | Unknown | `vector_suspected` visible (REQ-011-45); D4 |
| R4 | `jsqr` sin versión nueva desde hace años | Unknown | Sustituto `zxing-wasm` (MIT, 3,7 MB) |
| R5 | Cruz suiza oficial | Pending | Fixture con cruz en T3 |
| R6 | Falsos `fail` por pago parcial o anticipo | Proposed | D3: aprobable con motivo |
| R7 | PDF escaneado sin texto | Verified (por diseño) | Si la imagen de página supera 4 Mpx da `unreadable/limit`; si no, `absent`; OCR es S013 |
| R8 | nDSG: nombre del acreedor (posible persona física); deudor no guardado | Proposed | REQ-011-12/31 |
| R9 | Evasión del cruce: imagen cuadrada que jsQR no lee, o vectorial bajo el umbral y sin encabezados | **Parcialmente mitigado; no cerrado** (la 1.ª versión decía «mitigado») | REQ-011-13/45; el sistema nunca promete «no hay QR» (§1) |
| R10 | Esquema nuevo rompe pantallas con versiones anteriores | Pending | Test de pantalla con todas las versiones (REQ-011-19) |
| R11 | Falsos `unreadable`: logos vectoriales densos, escaneos > 4 Mpx, perfiles ICC o fuentes bajo el tope de 1 MB inflado, QR legibles que el reescalado rompe. Los 10 PDFs de `tests/eval/` no representan PDFs de Word, LibreOffice o bancos | Unknown | Fixtures 23 y escaneo; T10 con 3–5 PDFs reales anonimizados que aporte Vidal (Pending) |
| R12 | DoS por PDF de terceros: imágenes (mitigado con el prefiltro, medido), jsQR adversarial (acotado por reescalado; peor caso sin aislamiento ≈ 6 s), `getOperatorList` vectorial (432 MB con 687 KB; 1,57 GB con 3,4 MB) | **Mitigado en el sandbox por el prefiltro de bytes inflados; abierto con PDFs reales y en Vercel (Unknown)** hasta T10 | REQ-011-03/44/46, D10, D11, D14 |
| R15 | `pdf-lib` sin versión nueva desde 2022 y carga el PDF entero antes del tope | Unknown | D14; el prefiltro corre dentro del aislamiento; alternativas descartadas en D14 |
| R13 | Quien controla el PDF puede degradar un `fail` a `warn` haciendo ilegible el QR | Proposed (aceptado en D12) | Aviso destacado; no es una garantía |
| R14 | `worker_threads`/`resourceLimits` no disponibles o sin efecto sobre `ArrayBuffer` en Hobby | Unknown | T10; si no, D10 con 1 Mpx y riesgo R12 aceptado por Vidal, o plan B |

## 11. Siguiente paso
Aprobación de Vidal (spec + plan + D1–D14 y Q1). Después, T1 (estándar) y T2 (límites de Hobby, solo lectura, con su permiso) antes de congelar tests.

## 12. Cierre de hallazgos de la QA independiente
Solo se marca «Cerrado» lo corregido en el texto de esta versión.

| Hallazgo | Estado | Dónde |
|---|---|---|
| QA-1 `absent` evadible | Cerrado en el texto; **R9 sigue parcial** | REQ-011-13, 14, 16, 41, 45 |
| QA-2 límites no forzables | Cerrado en el texto; medición en T10 | REQ-011-03, 44, D10 |
| QA-3 a QA-8 | Cerrados (ver 1.ª revisión) | REQ-011-02, 26, 41–43, 06–08, 14; Diferencias |
| QA-9 a QA-15 | Cerrados | REQ-011-10, 24, 28, 29, 30, 31, 36–38 |
| QA-16 (nota de `qrcode`) | Cerrado: se **quita** la cita inexistente; el tamaño de `qrcode` es irrelevante (es `devDependency`) | — |
| N1 Bloqueante · imagen omitida invisible | Cerrado en la 2.ª revisión con el «hueco»; **sustituido por T-1** (el hueco es evadible; ver fila T-1) | REQ-011-03, 46 |
| N2 Bloqueante · coste de jsQR | Cerrado en el texto (reescalado y cifras medidas; se elimina «0,05 s/Mpx»); el corte por tiempo depende de D11 (Unknown) | REQ-011-03.5, 44, D10 |
| N3 Bloqueante · `getOperatorList` sin tope | **Cerrado a medias**: tope de operadores posterior y no reintento (REQ-011-44.2) sí; la memoria de una sola llamada solo se acota con aislamiento (D11, Unknown) | REQ-011-03.7, 44, D10, R12, R14 |
| N4 · conflicto con la spec 010 | Señalado y propuesto (D13); **no resuelto**, decisión de coordinación | REQ-011-19, §7, Diferencias |
| N5 · significado de `absent`; `vector_suspected` | Cerrado | §1, REQ-011-13, 45 |
| N6 · degradación `fail`→`warn` | Cerrado como riesgo y decisión | R13, D12 |
| N7 · referencias T9→T13 | Cerrado | REQ-011-28, 31, §7 |
| N8 · CA que faltan | Cerrado (17, 18, 22, 34, 35, 40) | §5 |
| N10 · `stored_invalid` | Cerrado (tabla 7×6) | REQ-011-43 |
| N11 · cita de §3.5 | Cerrado | §8 |
| N12 · T10 y Supabase | Cerrado en `tasks.md` | T10 |
| N13 · ámbitos fuera de AGENTS.md | Señalado, **no decidido** | `plan.md`, Diferencias |
| N14 · T12 | Cerrado en `tasks.md` | T12 |
| N15 · REQ-011-39 | Cerrado (CA de comportamiento) | REQ-011-39 |
| **3.ª pasada** (`qa-tercera-pasada.md`) | | |
| T-1 Bloqueante · el «hueco» es evadible | Cerrado en el texto con un prefiltro de dimensiones de imagen (REQ-011-03, 46); **depende de D14** (`pdf-lib`, Propuesta, Unknown con PDFs reales) | REQ-011-03, 13, 46, D14, §2 |
| T-2 Mayor · `vector_suspected` cuenta mal | Cerrado en el texto: se cuenta el tamaño de datos de ruta, no operadores; umbral Proposed | REQ-011-45 |
| T-3 · intento ≥ 2 | Cerrado en el texto: salta solo si un intento anterior dejó `ai_calls.ok`; el orden proveedor → `recordAiCall` → lector → guardado es Proposed (Verified que existe la tabla y sus columnas) | REQ-011-44.2 |
| T-4 · reescalado rompe QR legítimos | Cerrado en el texto: reescalada sin decodificar ⇒ `unreadable/not_decoded`; peor caso sin aislamiento ≈ 6 s corregido en D10 | REQ-011-03.5, D10 |
| N3 · memoria vectorial | **Mitigado, no cerrado:** 432 MB (cifra corregida); el tope de 1 MB inflado la acota a ≈ 185–230 MB en el sandbox; calibración con PDFs reales y Vercel Unknown | REQ-011-46, R12, D10 |
| T-5 · eval no habla de PDFs reales | Señalado en el texto; la calibración es T10 con PDFs que aporte Vidal (**Pending**) | REQ-011-03 (límite del CA), §6.2, R11 |
| T-6 · `ok` en reglas no evaluadas | Cerrado: estado derivado «no evaluada», sin cambiar el esquema | REQ-011-43, 33 |
| T-7 · `plan.md` | Cerrado (42 combinaciones; todas las versiones) | `plan.md` |
| T-8 · spec 010 desactualizada | **Señalado, no corregido** (otra carpeta): fila de «Diferencias detectadas» | §9 |
| T-9 · T6 anclado al hueco | Cerrado | `tasks.md` T6 |
| Sigue **abierto** | Normativa de SIX (R2), límites reales de Vercel (R1, R14), generadores reales (R3), cruz oficial (R5), memoria de `getOperatorList` (R12) | T1, T2, T6, T10 |

---
© 2026 VIDAL ECOSYSTEM.
