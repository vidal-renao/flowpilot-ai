# Segunda revisión independiente · Cierres de la QA de la Spec 013

- **Revisión:** independiente (`qa` + `security`), segunda pasada. No redacté la spec ni hice la primera QA. Fecha: 2026-12-18. Rama: `docs/fase-a-specs-010-013` (sin cambios de código, spec, plan ni tasks).
- **Revisado:** `qa-especificacion.md` (primera QA), `spec.md` (279 líneas, reescrita), `plan.md`, `tasks.md`, contrastados con `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `.github/workflows/ci.yml`, `docker/worker.Dockerfile`, `package.json`, `lib/ai/providers/local.ts` y `pdf-text.ts`, `tests/eval/evaluate.ts`, `AGENTS.md`, specs 010/011 y `estudio-tecnico.md` de 011.
- **Límite:** el repo no tiene `node_modules` instalado en este entorno; no pude ejecutar `npm ci/lint/test/build` ni `vitest`. Lo que afirmo de ESLint y vitest sale de leer la configuración (Verified por lectura, no por ejecución). `tsc` sí lo reproduje con un proyecto mínimo en el scratchpad.

## Veredicto: **Apto con cambios**
Los 4 Mayores y 7 menores de la primera QA tienen REQ que los recoge y casi todos dicen lo que afirman. **0 bloqueantes.** Ningún REQ ni tarea implementa OCR en producción, migra o despliega. Pero hay **2 cierres solo parciales** (M2 y M3), y **tres hallazgos nuevos de severidad Alta/Media** que conviene corregir antes de aprobar: el tamaño real del subconjunto ciego frente a los intervalos que promete la spec (N1), la medición `next build` que contradice REQ-013-01 (N4) y el reparto de ámbitos de T2 (N5).

## 1. Hallazgo → estado real
| Hallazgo | Estado | Evidencia |
|---|---|---|
| **M1** aislamiento en CI | **Cerrado** (con N4/N5 aparte) | `tsconfig.json:41-44` solo excluye `node_modules` y `supabase/functions`, con `include` `**/*.ts`/`**/*.mts` (l.34-40). **Reproducido con tsc**: sin exclude, `scripts/ocr-study/lines.ts` entra en el programa; con `"exclude": [..., "scripts/ocr-study"]` sale. Un `node_modules` anidado ya queda fuera de los comodines de TS (comprobado), así que el `.dockerignore`/exclude del `node_modules` anidado no hace falta para `tsc`. ESLint: `eslint.config.mjs` solo ignora `.next/out/build`; un ignore `scripts/ocr-study/**` basta (flat config ya ignora `**/node_modules/`). vitest: `vitest.config.ts:7` incluye `tests/**/*.test.ts` relativo a la raíz, no recoge `scripts/ocr-study/tests/` (por lectura). Raíz sin `workspaces` (`package.json`, Verified): `npm ci` no instala el estudio. CI: `ci.yml` job `app` corre `npm ci/lint/typecheck/test/build`; `next build` tipa con el mismo tsconfig. REQ-013-01 (l.64-65), 02 (l.67-68), 22 (l.73-75), D2 las prescriben bien. EARS correcto, CA verificables. |
| **M2** adaptador OCR → campos | **Cerrado parcial** | REQ-013-23 (l.117-120) define las dos capas y el adaptador. **Encaja con las firmas**: `extractFromLines(lines: readonly string[])` (`local.ts:461`) recibe `string[]`, y `pdfTextLines` (`pdf-text.ts:~54`) produce `string[]` agrupando por `Math.round(y)`. Pero queda sin cerrar la **procedencia campo → palabra** (ver N6): `extractFromLines` devuelve solo valor y confianza fija (0,95/0,9/0,6, `local.ts:19-27`); REQ-013-15 necesita la confianza de las palabras de Tesseract por campo y la spec no dice cómo se casa un valor con sus palabras. |
| **M3** estadística | **Cerrado parcial** | Tamaño mínimo 30 (REQ-013-06, l.85), subconjunto ciego ≥ 10 (l.87), campos clave y denominador (REQ-013-25), umbrales congelados (REQ-013-24), CA tautológico retirado (l.125). Bien aplicado el principio, **pero los números no cuadran** (N1) y la ceguera no es verificable (N7). |
| **M4** límites de Vercel | **Cerrado** | 250 MB Verified con fuente (spec l.33); memoria/timeout de Hobby Unknown con tarea de solo lectura (REQ-013-26, l.141-143, T1) y U5/U6 como fracción (l.171-181). Es honesto y defendible; ver N3. |
| m1 coherencia con 011 | **Cerrado** | REQ-013-05/13 (l.81, 110) ponen la imagen embebida como vía base; coincide con `specs/011-*/estudio-tecnico.md:76` (A1) y con `:66` (canvas = A2, Unknown en Vercel). Falta la protección de 011 S8 (N9). |
| m2 `npm ci` / `worker-image` | **Cerrado parcial (innecesario)** | El `.dockerignore` no protege nada: `docker/worker.Dockerfile` hace `COPY worker/...` explícito (l.8, 15), no copia el contexto entero. Es inofensivo, pero la spec lo presenta como requisito de que el job siga en verde (REQ-013-22 CA, l.74) y no lo es (N10). |
| m3 ámbito en `AGENTS.md` | **No cerrado (a la espera de Vidal)** | D9 (l.232) lo deja como pregunta, correcto. Pero su propuesta es insuficiente: N5. |
| m4 0,79 y revisión | **Cerrado** | CA tautológico retirado (l.125); R11 «Unknown» con tarea de lectura en T1; REQ-013-16 no afirma un aviso propio sin comprobarlo. |
| m5 huecos en U5/U6, red, SIMD | **Cerrado** | `docker --network none` (REQ-013-09, l.97), SIMD medido (REQ-013-08, l.94), emulación declarada limitada (REQ-013-12, l.108). |
| m6 EARS e IDs | **Cerrado** | IDs 01–28 únicos; REQ-013-04 usa lista blanca de rutas y hash (l.79). |
| m7 cadena de suministro | **Cerrado** | `npm ci --ignore-scripts` (l.67), núcleo 7.0.0 exacto, SHA de modelos, sin texto en salidas (REQ-018/28). |
| nDSG | **Cerrado** | REQ-013-07/18/27/28; los CA son comprobables por test. |

## 2. Puntos críticos
**(a) Exclusiones (M1).** Técnicamente correctas contra los archivos reales (tabla arriba). `scripts/ocr-study/` con `package.json` propio queda aislado de `tsc`, ESLint, vitest y `npm ci` raíz **con un `exclude`, un ignore y nada más**. Matiz: la spec dice «tres líneas de configuración» (D2, plan §4) pero REQ-013-01 enumera además la línea de scripts del `package.json` raíz; contar cuatro. Además el estudio **no es autónomo**: importa `local.ts`, `evaluate.ts` y estos importan `@/lib/ai/schema` (zod) y `pdfjs-dist` de `node_modules` raíz; su vitest necesita el alias `@` y un `npm ci` raíz previo (Verified por lectura de `evaluate.ts:4`, `local.ts:13-14`). La spec no lo dice.

**(b) Estadística (M3).** Cálculo (Wilson 95 %, z² = 3,84; regla de tres = 3/n; exacto = 1 − 0,05^(1/n)):

| n | límite superior con 0 errores: Wilson | regla de tres | exacto |
|---|---|---|---|
| 10 | 27,8 % | 30 % | 25,9 % |
| 20 | 16,1 % | 15 % | 13,9 % |
| 30 | 11,4 % | 10 % | 9,5 % |

«≈ 10 % con n = 30» (REQ-013-24, l.134) es correcto, **pero U1 se evalúa sobre el subconjunto ciego (≥ 10 documentos, l.87/171)**: con 10 documentos el límite es ≈ 28-30 %, no 10 %. U1 no es contradictorio (0 observados es alcanzable, y con probabilidad de que un error pase mod 97 ≈ 1/97 casi seguro se observa 0) pero **no demuestra nada**: la propia spec lo reconoce («evidencia débil»), aunque con la cifra equivocada. U3 ≥ 95 % sobre 10 documentos: incluso 10/10 tiene límite inferior Wilson de 72 %. U2 ≤ 1 % solo sería demostrable (0 errores) con ~300 observaciones independientes. Y REQ-013-25 (l.137) marca «indicativa» toda celda con n < 30 y dice que no decide sola: el subconjunto ciego tiene 10 documentos × 2 variantes (base y mala) = 10 observaciones por celda, así que **todas las celdas de U1–U4 son «indicativas»** y las reglas de decisión (l.185-190) no pueden decidir por construcción. Además las variantes del mismo texto no son muestras independientes (la spec lo admite, l.135, pero aplica Wilson sobre variantes en vez de sobre documentos).

**(c) Adaptador (M2).** Firmas coherentes (arriba). Detalle: `pdfTextLines` agrupa por `Math.round(y)` exacto en puntos, mientras el adaptador del estudio usa una tolerancia vertical relativa (REQ-013-23): el «techo» con líneas perfectas se midió con el agrupador de pdf.js, no con el del estudio; si hay go, el adaptador de producción habrá que medirlo de nuevo (el ADR debe decirlo). Ver N6 por la procedencia de la confianza.

**(d) Vercel (M4).** Defendible: U5b y U6* se expresan como fracción (50 % / 70 %) de un valor Unknown con tarea de verificación; las fracciones son Propuesta de Vidal. Ver N3 por la interacción U5/U5b.

**(e) Producción.** Ningún REQ ni tarea autoriza OCR en producción (REQ-013-01/03/20, plan §7, T10 «no hace merge»). Ninguna migración ni despliegue. **Pero** T6 (`next build` real, REQ-013-12) obliga a tocar `app/` o `package.json` raíz (N4).

**(f) Coherencia con 011 y 010.** 011: imagen embebida como base, canvas como comparación (Verified, `estudio-tecnico.md:65-66,76`); falta la mitigación del «PDF bomba» (S8, `maxImageSize`) (N9). 010: `SCHEMA_VERSION` 2 y `vat_breakdown` existen (`specs/010-*/spec.md` REQ-010-01); 010 y 011 declaran OCR fuera de su alcance (`010 l.18`, `011 REQ-011-37`). Coherente.

**(g) D9 y `AGENTS.md`.** `scripts/` sigue sin asignar. D9 amplía a `ai` solo `scripts/ocr-study/**`, pero T2 le hace editar `tsconfig.json`, `eslint.config.mjs`, `.dockerignore` y el `package.json` raíz (N5). `architect` en T1/T8/T9 escribe `docs/qa/`, journal y `MEMORY.md`: no están en su ámbito de `AGENTS.md` (solo `docs/adr/`, `specs/`); lo cubre el rol docs-keeper del encargo, pero conviene dejarlo escrito.

## 3. Hallazgos nuevos
| # | Sev. | Hallazgo | Cambio sugerido |
|---|---|---|---|
| N1 | **Alta** | El subconjunto ciego (≥ 10 docs, 10 observaciones por celda) hace «indicativas» todas las celdas U1–U4 y da límites ≈ 28 % (no 10 %); U2 ≤ 1 % y U3 95 % no son demostrables con esa n; el IC se calcula sobre variantes, no sobre documentos. | Subir el ciego a ≥ 30 documentos (conjunto ≥ 60 base, o ciego = 30 de 40) **o** declarar en U1–U4 que son «umbrales de alarma» y que decide Vidal con el IC delante; corregir REQ-013-24 («n = nº de documentos del ciego») y calcular Wilson por documento (agrupar variantes). |
| N2 | Media | U7 casi no discrimina: peor caso medido 1,7 + 44,2 (todas las variantes del núcleo) + 35 (canvas) + 31,3 (modelos 4.0.0) ≈ 112 MB < 125 MB. Y se mide solo lo «añadido»: pdfjs ya trae `@napi-rs/canvas` como opcional (011 S13). | Medir el **total trazado** frente a 250 MB (no solo el añadido) y evitar doble cómputo del canvas. |
| N3 | Media | U5 (≤ 15 s) y U5b (≤ 50 % del timeout) pueden contradecirse: si el timeout verificado es < 30 s, U5b manda y U5 es irrelevante; la spec no dice cuál prevalece. | Escribir «se aplica el más estricto» o fundir ambos en uno. |
| N4 | **Alta** | REQ-013-12 exige `next build` real en la rama aislada para el trazado (U7). Eso requiere una ruta en `app/` que importe `tesseract.js` y dependencias en el `package.json` raíz: choca con REQ-013-01 (l.64-65) y con el ámbito de `ai`. | Especificar que la medición se hace en una copia/worktree desechable que **nunca** se empuja, con su diff excluido del PR y anotado en el informe; o medir con `@vercel/nft` sobre el directorio aislado. |
| N5 | Media | T2 asigna a `ai` ficheros fuera de D9 (`tsconfig.json`, `eslint.config.mjs`, root `package.json`, `.dockerignore` → este último es `devops`). | Ampliar D9 a esos cuatro ficheros con nombre propio, o repartir `.dockerignore` a `devops` y el resto a otro implementador; con revisor distinto. |
| N6 | Media | Sin procedencia campo → palabras Tesseract no hay confianza por campo (REQ-013-15) ni curva de calibración; y `evaluate.ts` marca «peligroso» con confianza ≥ 0,9, valor que `extractFromLines` fija a 0,9/0,95. | Añadir un CA: el adaptador conserva `línea → palabras`; el mapeo `min(0,79, …)` se aplica **después** de `extractFromLines` y **antes** de `evaluateCase`; un valor sin palabras identificables recibe confianza 0,3. |
| N7 | Media | La ceguera no es verificable: el mismo agente `ai` genera, ajusta y mide; nada impide mirar el ciego al ajustar. | Fijar los ids del ciego en el manifiesto commiteado antes de la primera pasada OCR y calcular sus métricas una sola vez, en T7. |
| N8 | Baja | REQ-013-03 no aparece en ninguna tarea (solo en «todos» de T10). La regla 3 (l.188) habla de «U3–U7» (omite U1/U2/U8 y U7 no aplica a B) y no cubre B = Unknown (plan P1). `qa` revisa T1–T8 y luego ejecuta T10: revisa sus propias revisiones. | Asignar REQ-013-03 a T9; reescribir la regla 3 («cumple todo lo aplicable a B»); en T10 usar `qa` solo si no revisó tareas de código, o cambiar revisor. |
| N9 | Baja | Falta el límite de píxeles del «PDF bomba» de 011 S8 (`maxImageSize`) en la vía embebida. | Un CA en REQ-013-12 o 13: medir con `maxImageSize` fijado y anotarlo en el ADR. |
| N10 | Baja | El `.dockerignore` no es necesario (Dockerfile con `COPY` explícito) y una «tercera línea» de configuración innecesaria es superficie extra. | Quitarlo, o justificarlo como higiene sin atarlo a `worker-image`. |

## 4. Matriz REQ → tarea
| REQ | Tarea(s) | Observación |
|---|---|---|
| 01, 02, 22 | T2 | Ver N4/N5 |
| 03 | T10 (solo «todos») | **Huérfano** (N8): ponerlo en T9 |
| 04, 06, 07 | T3 | — |
| 05 | T3, T4 | — |
| 08 | T6, T7 | — |
| 09 | T4, T7 | — |
| 10, 11, 15, 18, 28 | T5 | 15 ver N6 |
| 12 | T6 | N4 |
| 13, 14, 23 | T4 | — |
| 16 | T1, T9 | — |
| 17, 27 | T7 (27 también T9) | — |
| 19 | T8 | — |
| 20, 21 | T9 | — |
| 24, 25 | T5, T8 | N1 |
| 26 | T1 | — |

**Plan/tareas:** 10 tareas (máximo cumplido). Puertas: **G0** bloquea T1 y T2 (columna «Depende de»); **G1** va dentro de T1 y no bloquea nada (U5/U6 pueden quedar como fracción), por lo que es opcional de hecho, no bloqueante; **G2** es posterior a T10 y la orden de merge es expresa (plan §3, T10). Revisor ≠ ejecutor en las 10 filas. Agentes según `AGENTS.md`: `architect` no escribe código; `ai` en `scripts/ocr-study/**` depende de D9 (aún sin respuesta); criterios de «hecho» verificables en las 10 tareas. Orden y dependencias coherentes (T5∥T6, T7 espera T1).

## 5. nDSG y seguridad
Bien resuelto: sin imágenes persistidas (REQ-013-07, borrado también en error), medición sin red con modelos locales (REQ-013-09), prohibición de descarga en caliente (REQ-013-27), métricas sin texto OCR y test de salidas (REQ-013-18/28), `npm ci --ignore-scripts` y núcleo 7.0.0 fijado (REQ-013-02). Pendiente menor: aserciones de vitest imprimen el valor real en fallos; los casos son sintéticos (inocuo hoy), pero el test de REQ-013-18 debería cubrir también la salida de vitest. N9 es el único riesgo de DoS futuro.

## 6. Verified vs Unknown
- **Verified:** líneas de `tsconfig.json`; ausencia de `workspaces`; reproducción con `tsc` del aislamiento; firmas `extractFromLines`/`pdfTextLines` (`string[]`); `evaluate.ts:7`; `CONFIDENCE`; `worker.Dockerfile` con `COPY` explícito; coherencia con 010 y 011; cuentas de Wilson/regla de tres.
- **Unknown:** ejecución real de `lint`, `vitest` y `worker-image` con el directorio presente (sin `node_modules` aquí); memoria y timeout de Hobby; traineddata (tamaños, licencia); comportamiento de la bandeja con campos a 0,79; si `@tesseract.js-data/*` incluye ambos modelos (4.0.0 y `best_int`) como asume la spec.

---
© 2026 VIDAL ECOSYSTEM.
