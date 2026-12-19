# Spec 013 · T1 · Verificación de Unknown (límites de Vercel, bandeja a 0,79, licencias)

- **Agente:** `architect` (solo lectura y documentos). **Fecha:** 2026-12-19. **Rama:** `spike/013-ocr-tesseract` (sin commit).
- **Requisitos:** REQ-013-26, REQ-013-16; riesgos R1, R8, R11.
- **Tipo de revisión:** **revisión propia** (autocomprobación del ejecutor). **La revisión independiente la hace `qa` después**; este informe no la sustituye.
- **Qué NO se hizo:** ni `vercel inspect`, ni otra herramienta MCP de Vercel que lea o cambie la cuenta, ni despliegues, ni cambios de ajustes (G1 no concedido). No se ejecutó OCR ni se escribió código o scripts en el repo. Instalaciones/medidas solo en `/tmp/claude-0/s/847178001754/scratchpad/t1-013/`.

## Resumen

| # | Pregunta | Etiqueta | Resultado en una línea |
|---|---|---|---|
| a1 | 250 MB descomprimidos por función | **Verified** (ya lo estaba; recontrastado) | Mensaje de error de build en la documentación |
| a2 | Memoria de Vercel Hobby (por defecto y máximo) | **Unknown** | La documentación consultada no da la cifra; con Fluid compute la memoria se fija en el panel |
| a3 | Timeout / `maxDuration` de Hobby (por defecto y máximo) | **Unknown** | Idem: se documenta cómo fijarlo y cómo leerlo (`vercel inspect --json`), no el tope por plan |
| a4 | `worker_threads` en funciones Node | **Unknown** | Sin fuente en la búsqueda; ver pendiente |
| b | Documento con campos a 0,79 y reglas `ok` | **Verified** (lectura de código) | Es «dudoso», **no** puede ser «Listo para aprobar» con `AI_MIN_CONFIDENCE` = 0,8; va a `revision`; no hay aprobación automática. Dos matices (abajo) |
| c1 | Licencia de `tessdata_best`, `tessdata_fast`, `tessdata` (tesseract-ocr) | **Verified** | Apache-2.0 en los tres (fichero `LICENSE`; README de `tessdata_best` lo dice expresamente) |
| c2 | Licencia de `@tesseract.js-data/{eng,deu,fra,ita}` | **Verified** (lo que declaran) + **hallazgo** | Declaran **MIT**, pero empaquetan modelos cuyo origen es Apache-2.0 y no incluyen fichero de licencia |
| c3 | Licencias de `tesseract.js` y `tesseract.js-core` | **Verified** | Apache-2.0 ambos; la spec se confirma |

---

## (a) Límites de Vercel Hobby, por documentación

Herramienta: `search_vercel_documentation` (búsqueda de documentación, índice de terceros Context7, no toca la cuenta). Consultas: límites de funciones Hobby/memoria/maxDuration/tamaño; duración por defecto y máxima; `worker_threads`; tabla de límites por plan; memoria de función en Hobby. **`WebFetch` a `vercel.com` falló** (`getaddrinfo ENOTFOUND vercel.com`: el host no está permitido en la red de la sesión), así que no se pudo leer la página completa de límites. Para leerla habría que permitir `vercel.com` en la red de la sesión (decisión de Vidal) o que Vidal consulte la página/el panel.

| Cifra | Etiqueta | URL y fragmento |
|---|---|---|
| 250 MB descomprimidos por función (el build falla si se supera) | **Verified** | `https://vercel.com/docs/functions/limitations` — «The Vercel Function "api/hello" is 300mb uncompressed which exceeds the maximum uncompressed size limit of 250mb.» Misma página: «If the function exceeds the 250 MB bundle size limit, enable large functions.» (existe una vía de «large functions»; la documentación consultada no dice si está disponible en Hobby: Unknown, y la spec no la usa) |
| Cómo medir el tamaño por función | **Verified** (procedimiento) | `https://vercel.com/docs/functions/limitations` — «Set the `VERCEL_ANALYZE_BUILD_OUTPUT` environment variable to 1 and redeploy to list each function's uncompressed size and largest files.» (**requiere redeploy**: no se usa en este estudio; T6 mide con `next build` local) |
| Memoria Hobby, por defecto y máxima | **Unknown** | `https://vercel.com/docs/project-configuration/vercel-json` — «With Fluid compute enabled, set memory in the dashboard instead.» `https://vercel.com/docs/functions/configuring-functions/memory` aparece solo como «Set function CPU tier … `standard` or `performance`» sin cifras de memoria por plan. **No hay cifra de Hobby en lo recuperado.** (Los «2 GB por CPU» que salen son de Sandbox y de Vercel CI, no de Functions: no aplican.) |
| Timeout Hobby, por defecto y máximo | **Unknown** | `https://vercel.com/docs/functions/configuring-functions/duration` aparece con ejemplos (`maxDuration` 5, 15, 30, 60, 500, 1800 s) pero **ningún fragmento fija el tope por plan**; un ejemplo de 1800 s exige «a supported runtime version» y no dice plan. Un ejemplo con 500 s no es el máximo de Hobby. **No usar esos ejemplos como cifra.** |
| `maxDuration` se puede fijar por ruta (`export const maxDuration`) | **Verified** | `https://vercel.com/docs/functions/configuring-functions/duration` — «Use the named maxDuration export in a route handler to set the maximum execution time. The value is in seconds.» (Next.js App Router) |
| Cómo leer timeout y memoria reales de un despliegue existente | **Verified** (procedimiento; **no ejecutado**) | `https://vercel.com/docs/functions/configuring-functions/duration` — «Run this command against a deployment URL to see each function's max duration and memory size … The JSON output lists max duration as `timeout` and memory size as `memorySize`.» → es el `vercel inspect <url> --json` de REQ-013-26, que sigue necesitando el OK G1 |
| `worker_threads` en funciones Node.js de Vercel | **Unknown** | Sin fragmento en la búsqueda. Relevante porque `tesseract.js` en Node usa `worker_threads` para su worker. Se verifica en T4/T6 con el emulador local (`docker run --memory`) y, para Vercel real, solo con OK de Vidal. Nota: la documentación sí dice que el runtime `nodejs` usa Fluid compute por defecto y lo ilustra con una función que instancia WebAssembly (`https://vercel.com/docs/functions/runtimes/wasm`), lo que respalda que **WASM en sí se admite**, pero **no** responde por `worker_threads` |

**Cómo quedan U5 y U6 (declarados como fracción, como pide REQ-013-26):**
- **U5b:** tiempo p95 ≤ 50 % del timeout verificado\*. **Sigue en fracción**; el timeout de Hobby es Unknown. Efectivo en A: `min(15 s, 0,5 × timeout)`.
- **U6:** memoria pico ≤ 70 % de la memoria verificada\* en A. **Sigue en fracción**; la memoria de Hobby es Unknown.
- **Qué lo cierra:** (i) `vercel inspect <url-ya-existente> --json` con OK G1 (campos `timeout` y `memorySize`), o (ii) que Vidal lea los valores en el panel (Settings → Functions) y los anote. Ambos son solo lectura y no despliegan.
- **Consecuencia del Unknown:** por la regla de decisión 6 y el riesgo P2 del plan, sin ese dato el resultado máximo de A es «go condicionado a verificar límites».

---

## (b) Bandeja, `doubtfulFields` y `auto_approvable`: documento con campos a 0,79 y reglas `ok`

**Pregunta:** ¿se muestra como dudoso? ¿va a `revision`? ¿qué umbral aplica? ¿hay aprobación automática posible?

### Respuestas (todas **Verified** por lectura de código; sin ejecutar nada)

1. **Umbral que aplica: `AI_MIN_CONFIDENCE`, por defecto 0,8.** `lib/env.ts:42` — `AI_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.8)`. Se inyecta como `minConfidence` en la extracción (`lib/server/extraction.ts:133`), en la validación (`lib/server/validation.ts:75`) y en la revisión (`lib/server/review.ts:132`). El rango admitido es 0–1 (`lib/env.ts:42`; el test usa 0,7: `tests/unit/env.test.ts:58`), así que **no es una constante**: se puede configurar por debajo de 0,79.
2. **¿Es «dudoso»? Sí, con el umbral por defecto.** `doubtfulFields` devuelve todo campo con `confidence < threshold` (`lib/ai/schema.ts:48-50`); 0,79 < 0,8. Se guarda en `extracted.doubtful` (`lib/server/extraction.ts:117`). En la pantalla de revisión cada campo con confianza < 0,8 muestra «· dudoso» (`app/(app)/panel/[id]/revision/[docId]/page.tsx:80-82`; texto `messages/es.json` clave `revisionDoc.dudoso`, `review-form.tsx:82-87`).
3. **¿Puede salir «Listo para aprobar»? No (con 0,8).** La regla `low_confidence` pasa a `warn` si hay algún campo dudoso (`lib/validation/rules.ts:38` y `:55`: `doubtful ? warn("low_confidence", doubtful) : ok("low_confidence")`). `auto_approvable` es `rules.every(status === "ok")` (`lib/validation/rules.ts:60`) → **`false`**. La bandeja resume por reglas: `fails > 0 → errores`, `warns > 0 → avisos`, y solo si no hay ninguno `listo` (`app/(app)/panel/[id]/revision/page.tsx:42-46`) → el documento muestra **«1 aviso»** (cuenta reglas, no campos). El mensaje «Todas las reglas están bien. Listo para aprobar.» solo sale si no hay ninguna regla distinta de `ok` (`app/(app)/panel/[id]/revision/[docId]/page.tsx:130-143`).
4. **¿Va a `revision`? Sí, y no por la confianza: todo documento extraído termina en `revision`.** `flowpilot.finish_for_review` pone `status = 'revision'` sin mirar la validación (`supabase/migrations/20261106011232_job_orchestration.sql:225`), y `save_validation` la llama siempre tras guardar (`supabase/migrations/20261109114316_validation.sql:124`). La bandeja lista `status = 'revision'` (`app/(app)/panel/[id]/revision/page.tsx:75`).
5. **¿Hay aprobación automática posible hoy? No.** `auto_approvable` se **calcula** (`lib/validation/rules.ts:60`; `lib/server/validation.ts:41`) pero **ningún código de `app/`, `lib/` o `supabase/` lo lee** (búsqueda por `auto_approvable` en `lib app supabase`: solo esas dos escrituras, el esquema `lib/validation/schema.ts:44` y tests). El único camino a `aprobado` es `review_document` con `p_approve = true` (`supabase/migrations/20261208120000_motivo_aprobacion.sql:79`), invocado por la persona revisora (`lib/server/review.ts:59-117`).

### Matices que la spec debe recoger (hallazgos de la lectura)

- **M-b1 · El tope 0,79 solo funciona mientras `AI_MIN_CONFIDENCE` > 0,79.** Si Vidal bajara la variable a ≤ 0,79 (el rango lo permite), un campo OCR a 0,79 dejaría de ser dudoso, `low_confidence` sería `ok` y, con el resto en `ok`, el documento mostraría **«Listo para aprobar»**. Hoy no hay aprobación automática, así que no se aprueba solo, pero la señal visual cambiaría. El «0,79» de REQ-013-15 es en realidad «estrictamente menor que el umbral efectivo», no una cifra absoluta.
- **M-b2 · Deriva ya existente: la etiqueta «dudoso» de la pantalla usa 0,8 fijo.** `app/(app)/panel/[id]/revision/[docId]/page.tsx:81` compara con `0.8` literal, mientras que la regla `low_confidence` usa la variable de entorno. Con el valor por defecto coinciden; si se cambia la variable, divergen. No lo arregla este estudio (no toca producción); se anota como hallazgo fuera de alcance.
- **M-b3 · Una aprobación con avisos no pide justificación.** `review_document` solo exige confirmación de reglas en estado `fail` (`supabase/migrations/20261208120000_motivo_aprobacion.sql:50-55`); un `warn` como `low_confidence` **no bloquea ni pide motivo**: la persona puede aprobar con un clic. Esto es coherente con D4 («todo campo OCR es dudoso y va a revisión»), pero significa que la garantía es «una persona lo ve», no «una persona lo comprueba campo por campo».
- **M-b4 · Guardar la revisión sube a confianza 1 los campos enviados.** El formulario envía los campos editables y `applyCorrections` los pasa a `confidence: 1` aunque la persona no los cambie (`lib/review/corrections.ts:78-86`, «cada campo corregido pasa a confianza 1»; el comentario de `20261208120000_motivo_aprobacion.sql:58-60` dice que el formulario manda los 11 campos con confianza 1). Tras guardar, `reviewed` no conserva «dudoso»; `extracted` (con la confianza del OCR) sí queda intacto. Relevante para la trazabilidad: el ADR no debe prometer que la confianza OCR sobreviva en el dato revisado.
- **M-b5 · El diagnóstico `no_text_layer` hoy sale antes que las reglas** (`app/(app)/panel/[id]/revision/page.tsx:38-39`). Si hay go, un diagnóstico nuevo (p. ej. `ocr_applied`) exige ampliar el `check` de la BD: la función rechaza cualquier valor que no sea `no_text_layer` (`supabase/migrations/20261120180000_extraction_diagnostic.sql`, bloque `if p_diagnostic is not null and p_diagnostic <> 'no_text_layer'`), lo que confirma el CA de REQ-013-16 (migración aditiva, ADR-0012 §2).

**Respuesta a la pregunta de REQ-013-16** («¿Listo para aprobar?»): **No**, con el umbral por defecto. «Aviso propio» no hace falta para que no figure como listo; sí podría hacer falta un indicador de «leído por OCR» (no existe: nada en el UI distingue OCR de capa de texto), que sería otra spec.

---

## (c) Licencias

Comandos ejecutados en `/tmp/claude-0/s/847178001754/scratchpad/t1-013/` (solo lectura del registro y de GitHub raw).

### c1 · Modelos originales de `tesseract-ocr` (**Verified**)

| Repositorio | Licencia | Evidencia |
|---|---|---|
| `tesseract-ocr/tessdata_best` | **Apache-2.0** | `curl https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/main/LICENSE` → «Apache License Version 2.0, January 2004» (10 173 bytes). Su `README.md`: «All data in the repository are licensed under the Apache-2.0 License, see file LICENSE.» |
| `tesseract-ocr/tessdata_fast` | **Apache-2.0** | `…/tessdata_fast/main/LICENSE` → «Apache License Version 2.0» (11 358 bytes) |
| `tesseract-ocr/tessdata` | **Apache-2.0** | `…/tessdata/main/LICENSE` → «Apache License Version 2.0» (11 358 bytes) |

Límites de la comprobación: el LICENSE de `tessdata_fast` y `tessdata` lleva el apéndice sin rellenar («Copyright [yyyy] [name of copyright owner]», línea 190) y no se leyó su README (solo el de `tessdata_best` declara la licencia en texto). La API de GitHub (`gh api …/license`) no está autorizada en esta sesión para esos repos; se usó el fichero raw. **No es una evaluación jurídica** (CLAUDE.md: sin afirmaciones de cumplimiento legal sin evaluación).

### c2 · Paquetes npm `@tesseract.js-data/*` (**Verified** lo declarado; hallazgo sobre su coherencia)

`npm view <pkg> license version dist.unpackedSize repository.url`:

| Paquete | Versión | `license` | `dist.unpackedSize` | Repositorio |
|---|---|---|---|---|
| `@tesseract.js-data/eng` | 1.0.0 | MIT | 13 876 967 B | `naptha/tessdata` |
| `@tesseract.js-data/deu` | 1.0.0 | MIT | 8 435 420 B | `naptha/tessdata` |
| `@tesseract.js-data/fra` | 1.0.0 | MIT | 6 988 041 B | `naptha/tessdata` |
| `@tesseract.js-data/ita` | 1.0.0 | MIT | 8 595 862 B | `naptha/tessdata` |
| **Suma** (las dos carpetas de modelos de cada paquete) | | | **37 896 290 B ≈ 36,1 MiB** | |

Contenido real del tarball `deu` (`npm pack`): `package/4.0.0_best_int/deu.traineddata.gz`, `package/4.0.0/deu.traineddata.gz`, `index.js`, `package.json`, `README.md`. **No hay fichero `LICENSE` ni `NOTICE`.**

**Hallazgo (R8):** el paquete declara MIT, pero su contenido son modelos entrenados cuyo origen (`tessdata_best` → carpeta `4.0.0_best_int`; la carpeta `4.0.0` apunta a los modelos «por defecto» de tesseract.js) está bajo **Apache-2.0**. La etiqueta MIT de npm describe el empaquetado, no necesariamente los modelos. Qué repositorio origina exactamente la carpeta `4.0.0` (¿`tessdata` o `tessdata_fast`?) es **Unknown**: no se pudo leer `naptha/tessdata` (GitHub no autorizado para ese repo). En los tres candidatos la licencia es Apache-2.0, así que la conclusión práctica no cambia: **tratar los traineddata como Apache-2.0**, incluir copia del texto de la licencia y la atribución al empaquetarlos (Apache-2.0 §4) y registrarlo en el ADR. Consecuencia para el tamaño: con la carpeta `4.0.0` descartada, solo se empaqueta `4.0.0_best_int` (≈ 6,65 MB gz los cuatro según la spec; esta cifra **no se re-midió aquí**, ver nota).

### c3 · `tesseract.js` y `tesseract.js-core` (**Verified**, contrasta con la spec)

| Paquete | Versión | `license` | `dist.unpackedSize` |
|---|---|---|---|
| `tesseract.js` | 7.0.0 | Apache-2.0 | 1 411 341 B |
| `tesseract.js-core` | **7.0.0** | Apache-2.0 | 45 262 431 B (≈ 43,2 MiB; coincide con los 44 248 KB de `du -sk` citados en la spec) |
| `tesseract.js-core` (`latest`) | 6.1.2 | Apache-2.0 | 30 606 788 B |

Contraste con la spec:
- `npm view tesseract.js@7.0.0 dependencies` → `"tesseract.js-core": "^7.0.0"` (y `opencollective-postinstall`, `wasm-feature-detect`, `node-fetch`, `idb-keyval`, `bmp-js`, `is-url`, `regenerator-runtime`, `zlibjs`) → confirma la necesidad de `--ignore-scripts`.
- `npm view tesseract.js-core dist-tags` → `latest: 6.1.2`, `next: 2.0.0-beta.13`, `beta: 6.0.0-0`: **la 7.0.0 existe pero no es `latest`** → confirma que REQ-013-02 debe fijar la versión exacta.
- `@napi-rs/canvas` 1.2.1 declara MIT (contrasta con la spec; la versión de la spec no se había anotado: **fijar 1.2.1 u otra exacta en T2**).

---

## Efecto sobre la spec (propuestas; **no se edita** `spec.md`, `plan.md` ni `tasks.md`)

Las aplican Vidal o `architect` tras la revisión independiente de `qa`.

1. **Contexto verificado (tabla):**
   - Fila «Vercel Hobby: 1024 MB…»: mantener **Unknown**; sustituir «no confirmados en la documentación» por «la búsqueda de documentación de Vercel (2026-12-19) no da cifras de memoria ni de timeout por plan; solo documenta cómo se fijan y cómo leerlos (`vercel inspect --json`, panel)». Añadir fila **Unknown**: `worker_threads` en funciones Node de Vercel.
   - Fila «Licencia de los modelos `traineddata` originales: Unknown» → **Verified, Apache-2.0** (tres repositorios, evidencia arriba). Añadir fila: `@tesseract.js-data/*` declaran MIT sin fichero de licencia; tratar los modelos como Apache-2.0.
2. **U5/U6:** sin cambio de redacción; siguen como fracción. Añadir a la nota de U5+U5b: «el límite efectivo de A queda Unknown hasta leer `timeout`/`memorySize` (G1 o panel); sin ese dato, A como máximo llega a *go condicionado* (regla 6)».
3. **R1:** mantener **Unknown**, anotar «250 MB recontrastado; memoria/timeout Hobby sin cifra en la documentación consultada; `vercel.com` no accesible desde la sesión del estudio». Opción nueva más barata que G1: que **Vidal lea los dos valores en el panel** (solo lectura).
4. **R8:** cerrar como **Verified (Apache-2.0)** y reformular: el riesgo restante es **de atribución** (copiar licencia y NOTICE al empaquetar; el paquete npm dice MIT sin fichero de licencia), no de permiso.
5. **R11 y REQ-013-16 (CA «Unknown»):** cerrar con la respuesta de (b): «Listo para aprobar» **no** aparece con 0,79 y `AI_MIN_CONFIDENCE` = 0,8; la bandeja muestra «1 aviso». Reformular REQ-013-15: el tope es **estrictamente menor que el `AI_MIN_CONFIDENCE` efectivo** (0,79 con el valor por defecto) y añadir CA: «un test del estudio comprueba que, con el valor por defecto, un documento con todos los campos a 0,79 y reglas `ok` produce `low_confidence = warn` y `auto_approvable = false`». Añadir al ADR: (i) `auto_approvable` hoy no se consume; cualquier futura aprobación automática debe excluir documentos leídos por OCR; (ii) M-b1 (bajar la variable a ≤ 0,79 cambia la señal a «Listo para aprobar»), (iii) M-b3 (aprobar con avisos no pide motivo) y (iv) M-b4 (guardar la revisión sube la confianza a 1 en `reviewed`).
6. **REQ-013-16 (CA del diagnóstico):** añadir la evidencia M-b5 (la función SQL rechaza cualquier diagnóstico distinto de `no_text_layer`) y que el UI hoy no distingue «leído por OCR»; un indicador sería parte de la spec de implementación.
7. **T1 «Hecho cuando»:** (a) queda **parcial** (250 MB Verified; memoria/timeout/`worker_threads` Unknown con vía de cierre G1/panel); (b) y (c) cumplidos. Propuesta: T1 pasa a **revisión de `qa`** con (a) abierta y T7 no se bloquea por ello (T7 depende de T1, y U5b/U6 ya se expresan como fracción).
8. **Hallazgo fuera de alcance (no es cambio de spec):** `page.tsx:81` usa 0,8 fijo en lugar de la variable de entorno (M-b2); proponer una tarea/issue aparte, no en este estudio.

## Pendientes y límites de este informe

| Pendiente | Estado | Quién |
|---|---|---|
| Memoria y timeout de Hobby (cifras) | **Unknown** | Vidal: panel o OK G1 (`vercel inspect <url existente> --json`) |
| `worker_threads` en Vercel | **Unknown** | T4/T6 en local; Vercel real solo con OK |
| Origen exacto de la carpeta `4.0.0` de `@tesseract.js-data/*` | **Unknown** | T2/T4 al fijar hashes; GitHub `naptha/tessdata` no autorizado en esta sesión |
| Tamaño gz de los traineddata (6,65 y 31,3 MB) | Sin re-medir aquí (cifra de la spec, «medida por el autor») | T2/T4 con hashes |
| Revisión independiente | **Pending** | `qa` |

Fuentes de la sesión: búsqueda de documentación de Vercel (Context7) y `registry.npmjs.org` / `raw.githubusercontent.com` por `npm view`, `npm pack` y `curl`. Ninguna herramienta de cuenta de Vercel usada.

---
© 2026 VIDAL ECOSYSTEM.
