# Spec 013 · T1 · Revisión independiente (`qa`, óptica `security`)

- **Revisor:** `qa` (no redactó ni ejecutó T1). **Fecha:** 2026-12-19. **Rama:** `spike/013-ocr-tesseract` (sin commit, sin cambio de rama).
- **Objeto:** `docs/qa/2026-12-19-spec-013-t1-verificacion.md` (no editado). Contraste con `specs/013-estudio-ocr-tesseract/tasks.md` (T1), `spec.md` (REQ-013-26, 16, 15; U5/U6; R1, R8, R11).
- **Criterio de hecho de T1:** «tres respuestas con etiqueta Verified o Unknown justificado, cada una con archivo:línea o URL/comando; U5 y U6 con el valor verificado o declarados como fracción. Sin despliegues ni cambios de ajustes».

## Veredicto: **Aceptada con cambios**

El criterio de hecho de T1 se cumple: las tres respuestas (a, b, c) llevan etiqueta y evidencia, U5/U6 quedan como fracción y no hay despliegues ni cambios de ajustes. Todas las citas de código son correctas. Los cambios pedidos afectan a la **propuesta de efecto sobre la spec** (una sugerencia contradice D4, una conclusión de R11 está incompleta), no a la verificación en sí. Ningún cambio es bloqueante para pasar a T2.

## Citas archivo:línea (releídas por mí)

| Cita del informe | Resultado | Comentario |
|---|---|---|
| `lib/env.ts:42` `AI_MIN_CONFIDENCE` default 0.8, rango 0–1 | **Correcta** | `z.coerce.number().min(0).max(1).default(0.8)`. `tests/unit/env.test.ts:58` usa 0.7 ✓ |
| `lib/ai/schema.ts:48-50` `doubtfulFields` | **Correcta** | `confidence < threshold` sobre todas las claves |
| `lib/validation/rules.ts:38` | **Correcta** | `doubtful = doubtfulFields(data, context.minConfidence)[0]` |
| `rules.ts:55` | **Correcta** | `doubtful ? warn("low_confidence") : ok(...)` |
| `rules.ts:60` | **Correcta** | `auto_approvable: rules.every(ok)` |
| `revision/page.tsx:42-46` | **Correcta** | fails→errores, warns→avisos, si no `listo`. También `:38-39` (`no_text_layer` primero) y `:75` (`status = revision`) ✓ |
| `revision/[docId]/page.tsx:81` | **Correcta** | `field.confidence < 0.8` literal (deriva M-b2 real) |
| `[docId]/page.tsx:130-143` «todoBien» | **Correcta** | solo si `rules.length === 0` y validación válida |
| `20261106011232_job_orchestration.sql:225` | **Correcta** | `status = 'revision'` sin mirar validación |
| `20261109114316_validation.sql:124` | **Correcta** | `save_validation` llama a `finish_for_review` |
| `20261208120000_motivo_aprobacion.sql:50-55` | **Correcta** | solo bloquea reglas `fail` sin confirmar; un `warn` no pide nada (M-b3 ✓) |
| `…motivo_aprobacion.sql:79` | **Correcta** | único `status = 'aprobado'` de la versión vigente de `review_document` |
| `lib/review/corrections.ts:78-86` | **Correcta** | `confidence: 1` para cada clave presente en `values` |
| `extraction.ts:133/117`, `validation.ts:75`, `review.ts:132` | **Correctas** | inyectan `AI_MIN_CONFIDENCE` |

Sin citas desfasadas ni falsas.

### Caso «campos obligatorios a 0,79 con reglas `ok`»
La conclusión es **correcta** con el valor por defecto: `low_confidence = warn` → `auto_approvable = false` → bandeja «1 aviso», nunca «listo»; va a `revision` por `finish_for_review`. No hay camino a `aprobado` sin persona: `grep` de `'aprobado'`/`review_document` en `lib app supabase` solo muestra `review_document` (service_role, invocada desde `lib/server/review.ts:174`) y lecturas (`exports.ts:81`, embeddings, retención). **`auto_approvable` no lo lee nadie**: confirmado con `grep -rn auto_approvable` en todo el repo (salvo `docs/` y `specs/`): solo `rules.ts:60`, `lib/server/validation.ts:41`, `lib/validation/schema.ts:44` (esquema Zod) y tests/fixtures. El hallazgo del 0,8 fijo (M-b2) es real.

## Discrepancias

| # | Severidad | Hallazgo | Cambio concreto |
|---|---|---|---|
| 1 | **Mayor** | **R11 cerrado a medias.** El informe dice «no puede salir Listo para aprobar» y trata M-b4 como un detalle de trazabilidad. Pero `saveReview` (`lib/server/review.ts:72-81`) aplica `applyCorrections` (confianza 1 en los campos editables) y **revalida sobre ese resultado**: tras el primer «Guardar», sin tocar ningún valor, `low_confidence` pasa a `ok` y el documento OCR puede mostrar «Listo para aprobar» y persistirse con esa validación. Sigue requiriendo una persona, pero la señal de duda desaparece tras guardar. | En la sugerencia 5, sustituir «“Listo para aprobar” no aparece» por: «no aparece al entrar en la bandeja; **sí puede aparecer tras el primer guardado** (M-b4 + revalidación en `review.ts:72-81`)». Añadir ese punto al ADR (y que quien decida el go lo vea). |
| 2 | **Mayor** | **Sugerencia 5 contradice D4.** Propone reformular REQ-013-15 a «estrictamente menor que el `AI_MIN_CONFIDENCE` efectivo». D4 (decisión de Vidal) fija el **tope 0,79**; reformular el requisito cambia lo decidido. M-b1 es un hallazgo válido, pero se resuelve como precondición, no cambiando el tope. | Mantener REQ-013-15/D4 intactos y añadir una **precondición/nota** («válido mientras `AI_MIN_CONFIDENCE` > 0,79; documentarlo en el ADR; una futura guarda de entorno sería otra spec»). Decisión sobre la redacción: Vidal. |
| 3 | **Menor** | La sugerencia 5 añade un CA nuevo («un test del estudio comprueba…») que excede T1 (solo lectura) y toca T5; es una adición de alcance. | Marcarla como propuesta para Vidal/`architect`, no como cambio asumido. |
| 4 | **Menor** | Sugerencia 4 («cerrar R8 como Verified; riesgo = atribución») formula una conclusión de licencias sin repetir el aviso «no es evaluación jurídica» (solo aparece en c1). Además la verificación cubre el `LICENSE` de los tres repos, pero el origen de `4.0.0` es Unknown (el informe lo admite). | Añadir a la sugerencia 4: «sin evaluación jurídica; origen de `4.0.0` Unknown». R8 «Verified (Apache-2.0 en los tres candidatos)» es aceptable con esa salvedad. |
| 5 | **Menor** | `@napi-rs/canvas`: el informe da licencia y versión, pero no `dist.unpackedSize` ni `latest` (pedidos en la tarea). Valores: MIT, 1.2.1, 186 585 B, `latest` 1.2.1. El paquete real trae binarios nativos por plataforma (optionalDependencies), no medidos. | Añadir esos valores; el tamaño relevante de binarios se mide en T2/T6 (no es Verified aquí). |
| 6 | **Menor** | Afirmación sobre Fluid compute por defecto en `nodejs` y la página `runtimes/wasm`: mi búsqueda no la reprodujo. No es base de ninguna etiqueta Verified (queda en nota), pero no la he podido contrastar. | Marcarla «no reproducida por `qa`» o retirarla; no afecta al Unknown de `worker_threads`. |
| 7 | **Menor** | Etiqueta 250 MB «Verified»: la documentación da el límite y un mensaje de error, pero no ata la cifra al plan Hobby. | Redactar «250 MB descomprimidos (documentado; no consta si varía por plan)». |

Sugerencias 1, 2, 3, 6, 7 y 8: correctas y dentro de alcance (3 «panel» ya lo admite REQ-013-26; 7 «T1 parcial» es prudente: el criterio de hecho admite Unknown justificado, por lo que T1 en rigor está cumplida; T7 no se bloquea porque U5b/U6 son fracción). Sugerencia 8 (0,8 fijo) es un hallazgo fuera de alcance bien tratado. Ninguna otra contradice una decisión de Vidal.

## Verified (con comando) vs Unknown (reverificación mía)

| Punto | Etiqueta | Comando / fuente |
|---|---|---|
| Citas de código (tabla) | **Verified** | `sed -n` de cada rango; `grep -rn auto_approvable` |
| Licencias npm: `tesseract.js` 7.0.0 Apache-2.0 (1 411 341 B; `latest` 7.0.0); `tesseract.js-core` `latest` 6.1.2, 7.0.0 Apache-2.0 (45 262 431 B); `@tesseract.js-data/{eng,deu,fra,ita}` 1.0.0 MIT (13 876 967 / 8 435 420 / 6 988 041 / 8 595 862 = 37 896 290 B); `@napi-rs/canvas` 1.2.1 MIT | **Verified** | `npm view <pkg> license version dist.unpackedSize`, `npm view tesseract.js-core dist-tags`, `npm view tesseract.js@7.0.0 dependencies` (incluye `opencollective-postinstall`) |
| `tessdata_best/_fast/tessdata` Apache-2.0 | **Verified** | `curl https://raw.githubusercontent.com/tesseract-ocr/<repo>/main/LICENSE` (cabecera «Apache License Version 2.0»); README de `tessdata_best`: «licensed under the Apache-2.0 License» |
| 250 MB descomprimidos | **Verified** (sin atar a plan) | `search_vercel_documentation` → `https://vercel.com/docs/functions/limitations` |
| `maxDuration` por ruta; `vercel inspect --json` da `timeout`/`memorySize` | **Verified** (procedimiento, no ejecutado) | `search_vercel_documentation` → `…/configuring-functions/duration` |
| Memoria y timeout de Hobby | **Unknown** | Mi búsqueda tampoco da cifra por plan; solo «with Fluid compute enabled, set memory in the dashboard» y ejemplos de `maxDuration` (5–1800 s) sin plan |
| `worker_threads` en Vercel | **Unknown** | Sin fragmento en la búsqueda |
| Origen de la carpeta `4.0.0` de `@tesseract.js-data/*` | **Unknown** | No verificable sin `naptha/tessdata` |

**U5/U6:** U5b ≤ 50 % del timeout y U6 ≤ 70 % de la memoria, en fracción, coinciden con `spec.md` (filas U5b, U6, nota «cifras con *» y regla de decisión 6, go condicionado). Etiquetas honestas: no se presentan ejemplos de `maxDuration` como tope de Hobby.

## Cumplimiento de restricciones
- `git status --short`: solo `?? docs/qa/2026-12-19-spec-013-t1-verificacion.md` (más este informe); sin cambios en `spec.md`, `plan.md`, `tasks.md` ni código. Sin despliegues ni cambios de ajustes.
- Esta revisión usó solo `search_vercel_documentation` de Vercel (sin `vercel inspect` ni herramientas de cuenta); G1 no concedido.
- Secretos/datos personales en el informe revisado: **ninguno** (búsqueda de patrones de token/clave/correo sin resultados; rutas de scratchpad no sensibles).

---
© 2026 VIDAL ECOSYSTEM.
