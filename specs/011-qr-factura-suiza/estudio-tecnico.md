# Estudio técnico · Spec 011 · Lectura del QR-factura suizo

- **Estado:** Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal (QA: `qa-especificacion.md`, `qa-cierres.md`, `qa-tercera-pasada.md`; cierre en `spec.md` §12).
- **Agente:** `architect`. **Fecha:** 2026-12-18.
- **Pregunta:** ¿dónde y cómo se decodifica el QR de la QR-factura de un PDF sin salir de planes gratuitos (ADR-0014), sin que nada salga de Suiza (constitución §5) y sin romper Vercel Hobby?

Etiquetas: **Verified** (comprobado, con comando o fuente) · **Implemented** (existe en el repo) · **Proposed** · **Pending** · **Unknown**.

## 1. Hechos del repo (Verified, leídos en esta sesión)

| Hecho | Evidencia |
|---|---|
| `pdfjs-dist` 6.5.438 ya se usa en el servidor para leer texto (`getDocument`, `getTextContent`) | `package.json`, `lib/ai/providers/pdf-text.ts` |
| En Vercel el «fake worker» de pdf.js falló y se arregló con `serverExternalPackages` + `outputFileTracingIncludes` solo para `/api/steps/extract` | `next.config.ts:13-21`, `MEMORY.md` (2026-11-20, PR #51 y #52) |
| `vercel.json` solo fija región `fra1` y framework; **no** fija `maxDuration` ni memoria | `vercel.json` |
| El tope de cuerpo en Vercel es 4,5 MB; la subida manual se limita a 4,4 MB | `next.config.ts` (`bodySizeLimit`) |
| El worker (`worker/`) es un bucle de sondeo sin dependencias en ejecución, imagen Alpine sin npm, que solo habla con la API con un token; **no descarga PDFs ni toca la base** | `worker/index.ts`, `docker/worker.Dockerfile`, ADR-0008 decisión 1 |
| El worker depende del PC de Vidal encendido (hoy Docker en `DESKTOP-BDJM3LU`) | `MEMORY.md` (spec 008), `docker/README.md` |
| El proveedor `local` no hace OCR ni lee imágenes: solo capa de texto | `lib/ai/providers/local.ts:1-4`, `pdf-text.ts:1-9` |
| `runExtraction` ya tiene el PDF (`downloadPdf`) y es el único sitio donde existen los bytes durante el pipeline | `lib/server/extraction.ts:75-80` |
| Los fixtures de evaluación se generan con un PDF mínimo escrito a mano, sin dependencias | `scripts/build-eval-fixtures.mts` |

## 2. Spike (Verified: ejecutado en `/tmp/claude-0/s/847178001754/scratchpad/qr-spike`, fuera del repo)

Entorno: Linux x64, Node v22.23.5. Instalación: `npm i jsqr qrcode pngjs @napi-rs/canvas zxing-wasm pdfjs-dist@6.5.438 pdf-lib`. Payload sintético Swiss QR (IBAN de ejemplo, referencia QRR de 27 dígitos).

| # | Prueba | Comando | Resultado |
|---|---|---|---|
| S1 | Tamaño en disco de candidatos | `du -sk node_modules/<paquete>` | `jsqr` 360 KB (sin dependencias, Apache-2.0); `zxing-wasm` 3,7 MB (MIT, WASM); `@napi-rs/canvas-linux-x64-gnu` **35 MB** (binario nativo, MIT); `pdfjs-dist` 38 MB. Metadatos: `npm view <p> version license dist.unpackedSize dependencies` → jsqr 1.4.0, zxing-wasm 3.1.9, @zxing/library 0.23.0 (11,8 MB, Apache-2.0), @napi-rs/canvas 1.2.1 |
| S2 | Decodificar QR sintético en PNG con jsQR | `node spike.mjs` | OK, payload idéntico (188 caracteres) |
| S3 | PDF con el QR **como imagen** → pdf.js `render` sobre `@napi-rs/canvas` (escala 3) → jsQR | `node spike.mjs` | OK, idéntico; 319 ms; lienzo 1785×2526 px |
| S4 | PDF con el QR **como imagen** → `page.getOperatorList()` + `paintImageXObject` → `page.objs.get` → RGBA → jsQR, **sin canvas ni binarios nativos** | `node spike2.mjs` | OK, idéntico; **74 ms**; 546×546 px |
| S5 | QR con parche central opaco (aproxima la cruz suiza; EC nivel M) a módulos de 3, 4 y 6 px | `node spike3.mjs` | OK en los tres, 16–25 ms |
| S6 | PDF con el QR **vectorial** (cuadrados rellenos) | `node spike.mjs` | pdf.js entrega 9.646 operadores y **ninguna imagen**: sin rasterizar no hay QR que decodificar; la prueba solo confirma el hecho, no decodifica |
| S7 | Algoritmos de la referencia: dígito de control QRR (módulo 10 recursivo) y SCOR (ISO 11649, mod 97) | `node -e` con los ejemplos conocidos de SIX | `210000000003139471430009017` → válido; `RF18539007547034` → válido; IBAN `CH5800791123000889012` y `CH4431999123000889012` pasan mod 97 |

### 2.1 Mediciones añadidas tras la QA independiente
| # | Hecho | Estado |
|---|---|---|
| S8 | **PDF bomba** (QA, `bomb.mjs`): un PDF de 47 KB con una imagen Flate de 4000×4000 → 0,9 s y 371 MB de pico; uno de 420 KB con 12000×12000 (144 Mpx) → 10,2 s y 1,9 GB de RSS, de los que jsQR (síncrono) tarda 6,9 s. Con `getDocument({ maxImageSize: 1_000_000 })` la imagen no se decodifica: 69 ms y 169 MB | Verified por QA (el spike original no lo midió; sin límites forzables A1 es un DoS) |
| S9 | `maxImageSize` y `enableScripting` existen en `pdfjs-dist@6.5.438`; **`isEvalSupported` no existe** (`grep -c isEvalSupported node_modules/pdfjs-dist/legacy/build/pdf.mjs` → 0) | Verified |
| S10 | `paintImageXObject` entrega `[id, ancho, alto]` (`node args.mjs` → `["img_p0_1",300,300]`): permite descartar por dimensiones antes de decodificar | Verified |
| S11 | Imágenes de 1 bit llegan como `kind: 1` empaquetado; los `ImageMask` van por `paintImageMaskXObject` y las imágenes en línea por `paintInlineImageXObject`; el spike S4 solo cubría RGB de 8 bit | Verified por QA (`onebit.mjs`) |
| S12 | UTF-8 con ECI 26 y `€ ’ ü` se decodifica idéntico; cruz aproximada en versiones 10, 20 y 25 a 2, 3 y 4 px/módulo; payload de 655 caracteres | Verified por QA (`eci.mjs`, `cross.mjs`, `dense.mjs`) |
| S13 | `@napi-rs/canvas` ya está en `package-lock.json` (1.1.1, `"optional": true`, l.595) como opcional de `pdfjs-dist`: el 35 MB de A2 no es un coste del todo nuevo; Unknown si el trazado de Vercel lo incluye hoy | Verified (lock), Unknown (Vercel) |
| S14 | `@hyzyla/pdfium` 3.0.1: MIT, 14,2 MB desempaquetados, rasterizador WASM; `mupdf` 1.28.6 es AGPL-3.0-or-later (descartado) (`npm view <p> license dist.unpackedSize`) | Verified (metadatos); no probado |
| S15 | **El «hueco» `save, transform, restore` no es fiable.** Una imagen mayor que `maxImageSize` no emite `paintImageXObject`; con `q cm Do Q` pelado queda un hueco, pero sin `q`, con `gs`, color de relleno, 2.º `cm` o `clip` no queda rastro, y un `q cm Q` vacío da un falso hueco | `t1.mjs`, `t2.mjs` en `/tmp/claude-0/s/847178001754/scratchpad/qa011c/` (pdfjs-dist 6.5.438) | Verified; el hueco se descarta como mecanismo |
| S18 | **Prefiltro `pdf-lib`**: lee Width/Height de los XObject imagen antes de pdf.js; detecta 5000×5000 en las seis formas de pintado; 4–11 ms, ≈ 60–67 MB de RSS. Con `zlib.inflateSync(maxOutputLength)` y tope de 1 MB inflado corta 100 000 y 300 000 `re` (832 116 B inflados con 50 000, pasa) | `pre.mjs` en `qa011c/` | Verified en PDFs sintéticos; PDFs reales (ICC, ObjStm, fuentes) Unknown; `pdf-lib` 1.17.1 MIT, 19,5 MB, última publicación 2022-05-12 (unmaintained) |
| S19 | **Reescalado a ≤ 1 Mpx**: un QR de 3 px/módulo en 2000×2000 deja de decodificar al reducirlo a la mitad. Criterio: ≤ 1 Mpx se decodifica tal cual; > 1 Mpx se reescala una vez y, si no decodifica, `unreadable/not_decoded` (nunca `absent`). Peor caso sin aislamiento ≈ 6 s (3 s + una candidata de 1 Mpx), no 3 s | `qa011c/` | Verified |
| S16 | Coste de jsQR (síncrono, QA 2.ª R4): 4 Mpx en blanco 123 ms; ruido 9,2 s; damero 1 px 43,1 s; damero 2 Mpx 7,3 s y 1 Mpx 2,8 s. No existe un «s/Mpx» fijo | Medición del revisor (`jsq.mjs`, `jsq2.mjs`) | Verified por QA; la cifra «≈ 0,05 s/Mpx» de la versión anterior se elimina |
| S17 | `getOperatorList` de un PDF vectorial (QA 2.ª R5): 687 KB → 300 000 operadores, 1,46 s, **432 MB** (117 KB/50 000 → 185 MB; 231 KB/100 000 → 233 MB); 3,4 MB → 1 500 000 operadores, 7,7 s, 1,57 GB; `getTextContent` del mismo PDF: 0,8 s y 174 MB | Medición del revisor (`vec.mjs`, `runv.mjs`) | Verified por QA; un tope de bytes no lo acota (contenido repetitivo comprime mucho). `worker_threads` en Hobby y si `resourceLimits` cubre `ArrayBuffer`: Unknown |

**Límites del spike (honestidad):** los QR son sintéticos; la cruz suiza real no se probó (S5 es un parche opaco); no se probó en Vercel (solo Linux x64 del sandbox); no se probaron QR vectoriales decodificados, ni PDFs de generadores reales, ni JPEG/JBIG2 embebidos, ni QR girado o de baja resolución. Todo eso queda **Pending** en la tarea T1 del plan.

## 3. Fuentes sobre límites de Vercel y sobre el estándar

| Dato | Estado |
|---|---|
| Límite de función: 250 MB descomprimidos | **Verified** (documentación de Vercel vía Context7: «exceeds the maximum uncompressed size limit of 250mb») |
| Cuerpo máximo 4,5 MB | Verified en el repo (`next.config.ts`, comentario) |
| Memoria 1024 MB y `maxDuration` por defecto en Hobby | **Unknown**: lo afirma el encargo, pero no se confirmó en la documentación y `vercel.json` no lo fija. Con Fluid compute la memoria se fija en el panel, no en `vercel.json`. Comprobar con `vercel inspect <url> --json` (campos `timeout` y `memorySize`) antes de T1 |
| Especificación Swiss QR (SIX Implementation Guidelines QR-bill, versión vigente 2.4 según la búsqueda, válida desde 2026-11-14; 2.3 válida hasta nov. 2027) | **Unknown en el detalle de campos**: `www.six-group.com` está bloqueado por el proxy de esta sesión (HTTP 403 y fallo de DNS en WebFetch). Los campos de la spec salen de memoria y llevan «Unknown — verificar contra SIX IG» |

## 4. Opciones

Criterios: **C0** coste cero (ADR-0014) · **nDSG** nada sale de Suiza (§5) · **Hobby** cabe en Vercel Hobby · **Mant.** mantenimiento · **Riesgo**.

| Opción | Descripción | C0 | nDSG | Hobby | Mant. | Riesgo | Cobertura |
|---|---|---|---|---|---|---|---|
| **A1** Servidor, imagen embebida, **sin canvas** | En `/api/steps/extract`: `pdfjs-dist` (ya presente) lee los `paintImageXObject` de cada página y `jsqr` decodifica | Sí (jsQR Apache-2.0, 360 KB, sin dependencias) | Sí | **Sí**: +0,4 MB al bundle, sin binarios, 74 ms en el spike (S4) | Bajo: una dependencia pura JS | Bajo. Pdf.js en Vercel ya está resuelto (PR #51/#52). `jsqr` lleva años sin publicar versión (1.4.0): Unknown si hay problemas con QR reales mal contrastados | Solo QR que el PDF guarda como imagen |
| **A2** Servidor, rasterizar con `@napi-rs/canvas` | pdf.js `render` sobre un canvas nativo + jsQR | Sí | Sí | **Unknown**: 35 MB de binario nativo (cabe en 250 MB), pero en el mismo runtime donde pdf.js ya dio problemas con el worker; hay que fijar `serverExternalPackages` y trazado del binario `linux-x64-gnu`; memoria de un lienzo A4 a escala 3 ≈ 1785×2526×4 ≈ 18 MB (cuenta hecha, no medida en Vercel) | Medio: dependencia nativa por plataforma | Medio. 319 ms en el sandbox (S3) | Imagen **y** vectorial |
| **A3** Servidor, rasterizar a mano rectángulos vectoriales | Leer los operadores de ruta (`constructPath`) de pdf.js, pintar los rectángulos en un mapa de bits propio y pasarlo a jsQR; sin canvas | Sí | Sí | Sí (pura JS) en teoría | Medio-alto: código propio sobre el formato interno de operadores de pdf.js, que cambia entre versiones mayores | Medio. **Unknown** si los generadores reales de QR-factura dibujan módulos como `re`/`rect` simples o como trazados con curvas/transformaciones | Vectorial rectangular |
| **A4** Servidor, rasterizador WASM (`@hyzyla/pdfium`) | Rasterizar la página con PDFium en WebAssembly y pasar el mapa de bits a jsQR; sin binario nativo y cubre imagen y vectorial | Sí (MIT) | Sí | **Unknown**: 14 MB, memoria de WASM y arranque en frío sin medir | Medio: dependencia WASM, otro motor de PDF además de pdf.js | Medio. No probada | Imagen y vectorial |
| **B** Leer solo la capa vectorial sin rasterizar | Equivale a A3 sin atajo: si el QR es imagen no sirve (S6) | Sí | Sí | Sí | — | — | Complemento de A1, no alternativa |
| **C** Decodificar en el worker (PC de Vidal) | El worker descarga el PDF por API, decodifica y devuelve el payload | Sí | Sí | Fuera de Vercel | **Alto**: el worker hoy no tiene dependencias, ni acceso a PDFs, ni imagen con herramientas; habría que añadir descarga de PDF, `pdfjs-dist` y `jsqr` a la imagen Alpine, un endpoint nuevo y un token con acceso a documentos (contradice ADR-0008 decisión 1, «sin credenciales») | **Alto**: depende del PC encendido; el paso `extract` no puede esperar a un tercero (constitución §4.4 pide no depender de n8n/equipos externos para guardar datos) | Sí, pero con coste arquitectónico |
| **D** Navegador al subir | Decodifica con `BarcodeDetector` o jsQR antes de enviar | Sí | Sí | Sí | Bajo en subida manual | **Descartada como vía principal**: la entrada por webhook y, en S012, por email, no pasa por el navegador; además el cliente es un borde no fiable: el payload sería un dato declarado por el usuario, no leído del documento | Solo subida manual |
| **E** No decodificar; leer el texto impreso del bloque de pago | Buscar IBAN, importe y referencia en el texto del PDF (ya lo hace `findIban`) | Sí | Sí | Sí | Bajo | Bajo, pero **no cumple el objetivo**: el ataque típico es que el texto impreso y el QR no coincidan, y E solo lee el texto. Útil como complemento (mejora de confianza del IBAN) | Solo texto |

## 5. Recomendación (Proposed)

1. **Opción A1 como base de la spec:** decodificar en el servidor, dentro del paso `extract` ya existente, con `jsqr` y las imágenes embebidas que entrega `pdfjs-dist` (sin canvas). Verified en sandbox (S4), coste cero, nada sale de Suiza, +0,4 MB.
2. **Cobertura vectorial: no prometida.** La mayoría de los generadores que se ven en la práctica pueden dibujar el QR como vector (Unknown: no se midió con generadores reales). La spec trata «QR vectorial no leído» como un estado visible (`qr_payload` en aviso, REQ-011-14), nunca como «no hay QR». La decisión D4 de Vidal elige entre: (a) quedarse con A1 y medir en T1 cuántos PDFs de generadores reales (sintéticos equivalentes) caen en vectorial; (b) añadir A3 (código propio, sin binarios); (c) añadir A2 (`@napi-rs/canvas`, con T1 de despliegue de prueba). **Recomendación: (a) y, si T1 mide que el vectorial es habitual, A3 antes que A2**, porque evita un binario nativo en el runtime donde ya hubo problemas.
3. **C queda como plan B** si A1+A3 no caben en Vercel (por tiempo o memoria): sería otra spec y otro ADR, porque cambia el contrato de seguridad del worker.
4. **D descartada; E complementaria, no sustituta.**
5. **Presupuesto de recursos (Proposed, 3.ª pasada):** PDF ≤ 10 MB; prefiltro `pdf-lib` (D14) que lee dimensiones de imagen (> 4 Mpx ⇒ `unreadable/limit`) e infla los streams con tope de 1 MB (S15, S18); `maxImageSize` como segunda barrera; jsQR solo sobre candidatas ≤ 1 Mpx (las mayores, un reescalado y, si no decodifican, `unreadable/not_decoded`, S19), ≤ 4 candidatas, ≤ 2 Mpx totales; ≤ 20 páginas, ≤ 40 imágenes, ≤ 300 000 operadores; `terminate()` en `worker_threads` si T2/T10 lo confirman (Unknown). Cualquier imagen sobre presupuesto o no examinada ⇒ `unreadable`, **nunca `absent`**; nunca un 500. El lector se salta en el intento ≥ 2 solo si un intento anterior lo ejecutó de verdad (`ai_calls` ok).
6. **Alternativas para el QR vectorial, por orden:** A3 (JS puro) → A4 (WASM, MIT) → A2 (nativo, ya opcional en el lock). Ninguna está medida; D4 de la spec lo decide tras T1.

## 6. Qué falta para pasar de Proposed a Verified (tareas de T1)

- Medir en un despliegue de **Preview** (no producción) tiempo, memoria y tamaño del bundle con `/api/steps/extract` ya cargando `jsqr` (`vercel inspect --json`). Requiere permiso de Vidal para desplegar: **Pending**.
- Confirmar `maxDuration` y memoria reales de Hobby (Unknown).
- Probar con PDFs sintéticos de varios estilos: QR como imagen PNG, JPEG, con transparencia (SMask), girado 90°, a baja resolución, con cruz suiza dibujada, y vectorial.
- Cerrar los «Unknown» normativos de la spec (§4): **Vidal debe aportar la IG de SIX vigente** (`ig-qr-bill-v2.4-en.pdf` o la versión que rija) o permitir `www.six-group.com` en la red de la sesión. Hasta entonces solo existe la fuente secundaria `swissqrbill` 4.4.4 (MIT), un implementador y no la norma (QA §3).
- Medir el pico de memoria con los fixtures bomba (S8) y los de ruido, damero y vectorial denso (S16, S17) con un arnés aparte de vitest, y fijar los topes de D10. La cifra de 300 MB de la versión anterior se retira hasta tener esa medición. Calibrar además el tope de 1 MB inflado con 3–5 PDFs reales anonimizados que aporte Vidal (Pending): los 10 PDFs de `tests/eval/` no representan Word, LibreOffice ni bancos.
- Comprobar si `worker_threads` con `resourceLimits` funciona en Hobby y acota la memoria real (D11).
- Medir la tasa de falsos `unreadable` con logos vectoriales densos (R11).

### 6.1 Sobre `jsqr` y mantenimiento
`jsqr` 1.4.0 sigue siendo la última versión publicada (QA §16); R4 sigue Unknown. Sustituto de menor riesgo: `zxing-wasm` 3.1.9 (MIT, 3,7 MB).

---
© 2026 VIDAL ECOSYSTEM.
