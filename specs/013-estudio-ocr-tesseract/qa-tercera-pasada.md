# Tercera revisión independiente · Cierres de la 2.ª QA de la Spec 013

- **Revisión:** independiente (`qa` + `security`), tercera pasada. No redacté la spec ni hice las revisiones anteriores. Fecha: 2026-12-18. Rama `docs/fase-a-specs-010-013` (sin cambios en spec, plan, tasks, código ni otros `qa-*.md`).
- **Revisado:** `git diff 6bc8eb7 81d1da4 -- specs/013-estudio-ocr-tesseract/`, `spec.md` (312 l.), `plan.md`, `tasks.md`, `qa-cierres.md`; contrastado con `lib/ai/providers/local.ts`, `tests/eval/evaluate.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `package.json`, `.gitignore`, `.github/workflows/ci.yml`, `docker/worker.Dockerfile`, `AGENTS.md`, `specs/011-*/spec.md`.
- **Límite:** sin `node_modules` en el entorno; no ejecuté `lint`/`vitest`/`build`. Lo de ESLint/vitest es lectura (Verified por lectura). Los cálculos estadísticos sí se ejecutaron (Python, sin red).

## Veredicto: **Apto con cambios**
Los 10 N-x y m2/m3 están mayoritariamente cerrados en el texto y **no hay cierres falsos**. Ningún REQ ni tarea toca producción, migraciones ni despliegue. Pero hay **un hallazgo nuevo de severidad Alta** (P1: 300 dpi + `maxImageSize` de 011 se contradicen) y varios Medios en la regla de decisión. Se arreglan con cambios de texto pequeños; no hace falta otra ronda estructural.

## 1. N-x → estado real
| Hallazgo | Estado | Evidencia |
|---|---|---|
| N1 ciego/IC | **Cerrado** (con matices M-a, M-b) | REQ-013-06 l.88-90: ≥ 60 base, ciego ≥ 30; REQ-013-24 l.143-146: n = documentos; cifras 28–30 % / 11 % **reproducidas** (§2). U1–U4 declarados «alarma». |
| N2 U7 | **Cerrado** | REQ-013-12 l.110 y fila U7: total trazado ≤ 125 MB (50 % de 250 MB Verified) con línea base sin OCR; sin doble cómputo del canvas. |
| N3 U5/U5b | **Cerrado** | Fila «U5+U5b» (el más estricto manda). |
| N4 `next build` vs REQ-013-01 | **Cerrado** (residual B-c) | REQ-013-01 CA l.66: copia desechable no empujada; D2 y «Diferencias» coherentes; REQ-013-12 la usa; T6 la ejecuta. No choca. |
| N5 T2 fuera de D9 | **Cerrado en texto; pendiente de Vidal** | D9 enumera por nombre los tres ficheros; plan §1 y tasks lo repiten; sin respuesta, T2 no los toca. |
| N6 confianza/peligroso | **Cerrado** (residual M-c) | Ver §3. |
| N7 ceguera | **Cerrado** (residual M-b) | REQ-013-06 CA N7: ids commiteados antes de la 1.ª pasada, `--final`, métricas del ciego una sola vez en T7; R13. Verificable por git. |
| N8 REQ-03 huérfano, regla 3, T10 | **Parcial** | REQ-013-03 → T9 (tasks l.17, cerrado). Regla 3 reescrita (cerrado, pero ver M-a). T10: mitigada, ver §4. |
| N9 PDF bomba | **Parcial** → ver P1 (Alta) | Cerrado por referencia a 011, pero la referencia introduce una contradicción con 300 dpi. |
| N10 `.dockerignore` | **Cerrado** | `docker/worker.Dockerfile` solo hace `COPY worker/...` (l.6, 17); no existe `.dockerignore`; `.gitignore` tiene `node_modules/` (patrón anidado), así que el CI (checkout limpio) no ve `scripts/ocr-study/node_modules`. |
| m2 (2.ª) autonomía / «cuatro líneas» | **Cerrado** | REQ-013-22 CA l.77. Las 4 líneas son **técnicamente correctas**: `tsconfig.json` `exclude` es `["node_modules","supabase/functions"]` → insertar `"scripts/ocr-study"` antes de `supabase/functions` añade 1 línea sin tocar otras; `eslint.config.mjs` `globalIgnores([...,"next-env.d.ts",])` tiene coma final → 1 línea; `package.json` `scripts`: 2 líneas en medio (el último, `n8n:bootstrap`, no se toca si se insertan antes). `vitest.config.ts` `include: ["tests/**/*.test.ts"]` no recoge `scripts/ocr-study/tests/`. Verified por lectura. |
| m3 (2.ª) ámbito AGENTS | **Propuesta en D9, pendiente de Vidal** | `ai` = `lib/ai/**`, `tests/contract/`; `scripts/` sin dueño (también existe `scripts/build-eval-fixtures.mts`). D9 amplía por nombre y puntual; no edita `AGENTS.md`. Coherente con la regla 2 de `AGENTS.md`. |

## 2. Estadística reproducida (Python, sin red)
Límite superior del IC95 % con 0 errores y límite inferior con 100 % de aciertos:
| n | Wilson sup. (0 err.) | Regla de tres | Exacto | Wilson inf. (100 %) |
|---|---|---|---|---|
| 10 | 27,8 % | 30,0 % | 25,9 % | 72,2 % |
| 30 | 11,4 % | 10,0 % | 9,5 % | 88,6 % |
| 60 | 6,0 % | 5,0 % | 4,9 % | 94,0 % |

La spec cita 27,8/30 (n=10), 11,4/10 (n=30), 72/89 inferior: **todo correcto (Verified)**. Con n=60 (ciego completo si fuera todo) el límite sería ≈ 5–6 %; no se cita y no hace falta.

**Coherencia U1–U8 y regla de decisión.**
- U1–U4 «alarma»: U1 = «0 observados + límite aceptado por Vidal» es decidible solo con humano; es honesto, no manipulable por el ejecutor (umbrales congelados al aprobar, REQ-013-24; regla 5 prohíbe redondear).
- **M-a (Media): la regla de decisión tiene huecos y una contradicción.** (1) Regla 1 (ninguna cumple U1+U8+U3 → no-go), 2 (todo → go A), 3 (solo B → condicionado B) no cubren «A cumple U1/U3/U8 pero incumple, p. ej., U5 o U7 y B no se midió»: queda sin criterio salvo la regla 5 (humano). REQ-013-20 permite «go condicionado (a qué)» sin una regla que lo produzca. (2) Regla 4 (go acotado por idioma) exige evaluar por idioma, pero REQ-013-25 marca «indicativa» toda celda n < 30 y dice que no decide sola; con un ciego de ~30 documentos repartidos en 4 idiomas (IT ≥ 4 en toda la base, quizá 2 en el ciego) la regla 4 es indecidible por construcción. (3) La regla 2 dice «→ go para A», mientras REQ-013-24 dice que el go lo decide Vidal con el IC delante: matizar «→ recomendación de go».
- Regla 3 «B Unknown no puede ganar»: no es manipulable al alza (nunca da go gratis a B) pero sesga a no-go si B no se logra instalar (P1 del plan). Aceptable si el ADR lo dice (ya lo exige).
- **M-b (Media): unidad estadística ambigua.** REQ-013-24 fija n = documentos del ciego; REQ-013-25 define las tasas con **campos** como denominador. Un Wilson con n = documentos sobre una tasa de campos no está definido. Falta decir: «la unidad es el documento (un documento cuenta 1 si tiene ≥ 1 campo clave con error silencioso)» o usar campos agrupados por documento. Además, con 30 documentos, un único error de importe da 3,3 % > 1 % de U2: U2 ≤ 1 % **solo es cumplible con 0 errores**; decirlo.
- **Ciego ≥ 30 dentro de ≥ 60 base con 3 tipografías (REQ-013-06):** generable. No es trivial en cantidad, pero **la ceguera es débil en lo sustantivo**: las mismas plantillas/fuentes generan desarrollo y ciego, solo cambian números y proveedores; el ciego no mide generalización a layouts nuevos. Se declara parcialmente (R3, D8). Sugerencia: reservar al menos 1 de las 3 familias tipográficas (o 1 plantilla de maquetación) exclusivamente al ciego, y estratificar por idioma (≥ 4 IT repartidos 2/2).

## 3. N6 · REQ-013-15 y REQ-013-29 frente al código
- Firma real: `extractFromLines(lines: readonly string[]): InvoiceExtraction` (`local.ts:461`), exportada. `CONFIDENCE` = 0,95/0,9/0,6/0,6/0 (`local.ts:19-27`). `InvoiceExtraction` = `{campo: {value, confidence}}`; `evaluateCase(expected, got)` (`evaluate.ts:34`) solo lee `read.value` y `read.confidence`: aceptar un objeto con confianza sustituida es trivial. **Orden «mapeo tras `extractFromLines`, antes de `evaluateCase`» implementable (Verified).**
- Peligroso: `DANGEROUS_CONFIDENCE = 0.9` (`evaluate.ts:7`), `dangerous = (wrong|invented) && confidence >= 0.9`. Pasar `confianza_cruda/100` en una segunda llamada da exactamente «peligroso-OCR ≥ 90». **Implementable sin modificar `evaluate.ts` (Verified).** Observación: el mapeo `min(0,79, c/100×0,85)` llega al tope con c ≥ 93,0; la segunda llamada no mide calidad (la spec lo dice).
- **M-c (Media→Baja): casado valor → palabras.** Implementable para valores que figuran literalmente en una línea (CHE, IBAN, importes, fechas, número). **No lo es de forma literal** para campos derivados o normalizados: `vat_amount`/`net_amount` derivados por aritmética (`CONFIDENCE.derived`), fechas normalizadas a ISO (`2026-12-18` frente a `18.12.2026`), importes con `'` y `.`/`,`, moneda, `vat_rate`. REQ-013-29 solo cubre espacios, `'` y separadores de IBAN/CHE; faltan fechas y números. La salvaguarda existe (sin palabras → 0,3 y se cuenta), así que el fallo es seguro, pero sesgaría la curva de calibración con muchos 0,3. Cambio: añadir al CA «fechas (formatos DE/FR/IT/EN → ISO) e importes (separadores, decimales) se normalizan antes de casar; los campos derivados reciben 0,3 y se informan aparte, fuera de la curva».

## 4. N4/N5/N10, producción y T10
- `next build` en copia desechable: **no choca** con REQ-013-01, que lo contempla expresamente (CA l.66). Residuo **B-c (Baja):** el trazado local de `next build` no es el empaquetado de Vercel (puede incluir/excluir distinto); decir en REQ-013-12/U7 que es una **estimación local** y que el valor definitivo es Pending con OK de Vidal. Un `git worktree` necesita HEAD separado o rama propia: aclarar «worktree en HEAD detached».
- Producción/migraciones/despliegue: REQ-013-01, 03, 20; plan §7; D5; T10 «no hace merge». **Ninguna REQ ni tarea los toca (Verified por lectura).** `vercel inspect` es solo lectura y con OK (G1).
- **T10:** `qa` ejecuta tras revisar T1, T3, T4, T6, T7, T8 (+ T5 junto a `security`); `security` revisa T10 pero también revisó T2, T5, T9. Revisor ≠ ejecutor se cumple en la letra; independencia real es parcial en ambos sentidos. La mitigación (T10 solo traza REQ→evidencia, repite CI, comprueba diff, no re-aprueba) es **aceptable** si el informe de T10 se etiqueta «revisión parcialmente independiente» y Vidal lo asume (la spec ya lo deja como decisión suya). No exige reasignar.
- Puertas: G0 bloquea T1 y T2 (columna «Depende de»); G1 dentro de T1 y **no bloquea** nada (U5/U6 caen a «fracción»), por tanto no es bloqueante en sentido estricto, pero es una puerta de consentimiento, no de calidad: aceptable; G2 tras T10 con orden expresa de merge. Sin cambios necesarios, solo no llamarla «bloqueante» en el informe.

## 5. Hallazgos nuevos
| # | Sev. | Hallazgo | Cambio concreto |
|---|---|---|---|
| **P1** | **Alta** | **300 dpi contradice el `maxImageSize` de 011.** Un A4 a 300 dpi son 2480×3508 = **8 699 840 px**; 011 fija `maxImageSize: 4_000_000` (D10, REQ-011-39) y pdf.js **omite** imágenes mayores sin emitir operador (`011/spec.md:27,84`). 200 dpi = 3 868 706 (cabe), 150 dpi = 2 174 960. Resultado: las 300 dpi de la matriz (REQ-013-05) y del caso límite l.211 («hasta A4 a 300 dpi con el `maxImageSize` de 011») **fallan siempre en la vía base**, rompen U8 («100 % de imágenes obtenidas sin excepción») y contaminan «% donde basta la embebida». | Decir en REQ-013-13/05 que, con el límite de 011, 300 dpi **no se obtiene por la vía embebida** y el informe lo trata como resultado (no excepción) y mide 300 dpi solo con A2 (rasterizar) o con límite elevado en el entorno del estudio, anotando que 011 lo rechazaría; U8 se evalúa sobre 150/200 dpi en la vía base. Quitar «hasta A4 a 300 dpi» del caso límite. Avisar a 011 de que un escaneo de 300 dpi quedaría fuera de su lector. |
| P2 | Media | Regla de decisión incompleta (M-a). | Añadir regla 6: «si ninguna regla 2–4 aplica pero se cumplen U1, U3, U8 → go condicionado, el ADR enumera U incumplidos y decide Vidal»; reformular regla 2 como «recomendación»; regla 4 solo con n ≥ 30 por idioma o declarar que se decide por agregado y los idiomas se reportan como indicativos. |
| P3 | Media | Unidad estadística ambigua (M-b) y U2 ≤ 1 % solo con 0 errores. | Definir la unidad (documento) y decir que con n = 30 U2 solo admite 0 errores. |
| P4 | Media | Ciego poco independiente (misma plantilla/fuente) y sin estratificación por idioma. | Reservar una tipografía o maquetación al ciego; repartir IT 2/2. |
| P5 | Baja | Casado valor→palabras sin normalización de fechas/números/derivados (M-c). | Ver §3. |
| P6 | Baja | Trazado local ≠ trazado Vercel (B-c); worktree en HEAD detached. | Ver §4. |
| P7 | Baja | Trazabilidad de la 2.ª QA en `spec.md` declara «N4 cerrado… falta confirmarlo en T6» y N9 «cerrado» sin el matiz P1. | Actualizar N9 a «Parcial hasta P1». |

## 6. Regresiones (011, 010, matriz, tareas, nDSG)
- **011:** `maxImageSize` por referencia es lo correcto, pero produce P1. La vía A1 embebida y canvas como A2 coinciden con 011. **010:** `vat_breakdown`/`SCHEMA_VERSION` 2 citados; coherente. Ambas dejan el OCR fuera.
- **≤ 10 tareas:** 10 (Verified). **Revisor ≠ ejecutor** en las 10 filas (con la salvedad de T10). `architect` escribe `docs/qa/`, journal y `MEMORY.md` fuera de su ámbito de `AGENTS.md` (declarado vía rol docs-keeper; aceptable).
- **nDSG:** imágenes en temporal borrado también en error (REQ-007); métricas sin texto ni valores (REQ-018/028, incluye salida de vitest); traineddata locales y descarga en caliente prohibida (REQ-009/027); procesamiento íntegro propio (REQ-017); `npm ci --ignore-scripts` y núcleo 7.0.0 exacto (REQ-002). Sin regresiones.

## 7. Matriz REQ → tarea (actual)
| REQ | Tarea(s) | Observación |
|---|---|---|
| 01 | T2 (+T6 por la copia desechable) | OK |
| 02, 22 | T2 | OK |
| 03 | **T9** | Antes huérfano; ahora asignado y en «Hecho cuando» |
| 04, 06, 07 | T3 | OK |
| 05 | T3, T4 | P1 |
| 08 | T6, T7 | OK |
| 09 | T4, T7 | OK |
| 10, 11, 18, 28 | T5 | OK |
| 12 | T6 | OK |
| 13, 14, 23 | T4 (13 también T6) | P1 |
| 15, 24, 25, 29 | T5 (24/25 también T8) | P3, P5 |
| 16 | T1, T9 | OK |
| 17, 27 | T7 (27 también T9) | OK |
| 19 | T8 | OK |
| 20, 21 | T9 | OK |
| 26 | T1 | OK |
Sin REQ huérfanos (01–29 cubiertos). T10 cubre «todos» como trazabilidad.

## 8. Verified vs Unknown
- **Verified:** firmas y constantes de `local.ts`/`evaluate.ts`; contenido de `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `package.json`, `.gitignore`, `worker.Dockerfile`; cálculos de Wilson/regla de tres/exacto; 8 699 840 px a 300 dpi A4 frente a 4 000 000; `maxImageSize` y omisión sin operador en 011; matriz y ≤ 10 tareas.
- **Unknown:** ejecución real de `lint`/`vitest`/`worker-image` con el directorio; memoria y timeout de Vercel Hobby; tamaños de traineddata y licencia; tratamiento de la bandeja con campos a 0,79; si el trazado `next build` local equivale al de Vercel; comportamiento exacto de pdf.js 6.5.438 con imágenes entre 4 y 8,7 Mpx (lo afirma 011, no lo repetí).

---
© 2026 VIDAL ECOSYSTEM.
