# QA tercera pasada · Spec 010 · IVA mixto y líneas editables

- **Revisor:** tercer revisor independiente (`qa` + `security`). No redactó la spec ni hizo las revisiones anteriores.
- **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013` (sin cambiar de rama, sin commit). Solo lectura.
- **Alcance:** `git diff 6bc8eb7 81d1da4 -- specs/010-*/` (spec, plan, tasks) frente a `qa-cierres.md` (N-1…N-13, §5), más el código real: `lib/review/corrections.ts`, `lib/validation/{schema,rules}.ts`, `supabase/migrations/*motivo_aprobacion*.sql`, y los diffs de la 011 sobre `VALIDATION_SCHEMA_VERSION`.
- **Etiquetas:** **Verified** = comprobado por lectura de código/SQL/spec. **Unknown** = no comprobado. No se ejecutó ningún test.

## Veredicto: **Apto con cambios** (ningún Bloqueante)

Los Mayores de la segunda revisión están cerrados de verdad, salvo la parte que depende de Vidal (N-3, N-13d). Hay **1 Mayor nuevo** (orden T3/T4 imposible de compilar y bloqueo por la 011 mal acotado) y varios Menores. Con los cambios de §3 queda apto para aprobar.

## 1. N-x → estado real

| N | Estado | Evidencia |
|---|---|---|
| N-1 | **Cerrado** | `spec.md:142-148` (REQ-010-28): equivalencia `null ≡ [] ≡ ausente`, «conservar el objeto vigente tal cual» y CA con `lines={null,0}` + centinela sin filas. EARS correcto (WHEN/SHALL). Caso concreto (v1 de `local`, `lines={value:null,confidence:0}`, solo Guardar): el servidor conserva el objeto vigente, así que `p_reviewed.lines` es idéntico; el SQL compara solo `value` cuando el campo es objeto con `value` (`motivo_aprobacion.sql`, bloque `v_fields`) → `null` frente a `null` no es distinto → `fields` vacío → sin `document.corrected`; `low_confidence` lee la confianza conservada (0) → intacto. `applyCorrections` hoy solo toca las 11 claves de cabecera (`corrections.ts:79-84`) y `{...base}` no añade `vat_breakdown` en un v1, coherente. Reserva menor: M-5. |
| N-2 | **Cerrado con reserva** | D12 y REQ-010-22 (`spec.md:171-172`, `tasks.md:87-88`): condición de parada ligada al par T6 (fixture del `reviewed` real) + T7 (RLS con base v1), más caso de contraste con `vat_breakdown:{value:null}` explícito que **sí** audita (demuestra por qué se omite). Ya no es tautológico: la entrada de T7 la produce `saveReview`, no el test. Reserva: nada obliga a que el fixture no se desactualice (M-2). Alcanzable: si el fixture lleva una clave con `value` distinto de la base, el audit la marca. |
| N-3 | **Cerrado en texto; decisión pendiente de Vidal** | REQ-010-20/21 (`spec.md:158-167`) ya no escriben cubo con un solo tipo; D7 (`:~D7`) lo recoge como Propuesta con alternativa. Correcto que quede Pending. Ver M-6 (texto del Objetivo). |
| N-4 / D14 | **Cerrado** | PR único: `plan.md:5`, `tasks.md:78,93`, REQ-010-25 (`spec.md:183`), D14. Verified: `tests/i18n/catalogos.test.ts` no itera `RULE_CODES`, así que la CI de la Fase 1 no se rompe por falta de `reglas.*`; solo faltaría el texto en runtime (no se pinta, `plan.md:15`). Fase 1 = T1–T10 (10), Fase 2 = T11–T17 (7). Sin incoherencia entre fases salvo M-1 y M-3. |
| N-5 | **Cerrado** | `tasks.md:93`: el cierre no reasigna; ningún implementador revisa lo suyo (T10 `qa`→`security`; T14 `qa`→`security`; T15 `security`→`qa`). |
| N-6, N-8 | **Cerrado** | `spec.md:145-146`. |
| N-7 | **Cerrado** | `spec.md:66`; T6 (`tasks.md:87`). Hueco menor M-4. |
| N-9 | **Parcial** | `spec.md:99-105`, `tasks.md:85`: `validationResult` pasa a unión, `validationWriteSchema` para `lib/server/validation.ts`, páginas sin cambio de importación, doble e2e y `datos.spec.ts` citados. Faltan: el tipo `ValidationResult` (`schema.ts:49`, usado en `rules.ts:7,59`) pasa a ser unión y `validateInvoice` debe devolver el tipo de escritura; `schema.ts:44` usa `.length(RULE_CODES.length)`, que ya no sirve (11 en v1, 13 en v2). Consumidores verificados: `revision/page.tsx:40`, `[docId]/page.tsx:75`, `lib/server/validation.ts:51`, `tests/validation/rules.test.ts:39,95,96`, `tests/e2e/datos.spec.ts:34`; `tests/rls/*` no parsean. Ver M-1. |
| N-10, N-11, N-12 | **Cerrado** | T3 crea `purity.test.ts` y el espía (`tasks.md:84`); T8 espía (`:89`); `spec.md:136`. |
| N-13a,b | **Cerrado** | REQ-010-26 → T11, T12 (`spec.md:188`); T12 antes que T11 (`plan.md:50`). Reserva M-3. |
| N-13c | **Cerrado como propuesta** | D14 (decide Vidal). |
| N-13d | **No cerrado, declarado** | `plan.md:52-58` lo pide a Vidal. Correcto como Pending, no es cierre falso. |
| Coordinación 011 | **Parcial** | Ver §4. |

## 2. Hallazgos nuevos

| # | Sev. | Hallazgo | Cambio concreto |
|---|---|---|---|
| M-1 | **Mayor** | **Orden T3→T4 imposible y bloqueo mal acotado.** T3 añade las reglas `vat_breakdown` y `lines_total` en `rules.ts`, cuyo tipo `RuleResult.code` es `z.enum(RULE_CODES)` y cuyo campo `vat_breakdown` vive en `fieldName` (`schema.ts:5-38`); ambos se amplían en T4, que depende de T3 (`plan.md:49`). T3 no compila sin T4. Además, `plan.md:61` y `tasks.md:85` bloquean «solo T4» hasta la decisión con la 011, pero T3, T6, T7 y T10 dependen de ese cambio. | Mover a T3 (o a una T3a) la ampliación de `RULE_CODES`, `fieldName` y los tipos; dejar en T4 solo la unión de lectura, `validationWriteSchema` y el recuento por versión (v1=11, v2=13 en vez de `RULE_CODES.length`). Escribir que la decisión D13 de la 011 bloquea **T4 y todo lo que dependa de él** (T6, T7, T10), o, mejor, hacer de D13 una decisión de Vidal previa a aprobar y quitar el bloqueo. Añadir `lib/validation/rules.ts` y el tipo `ValidationResult` a T4. |
| M-2 | Menor | El fixture compartido T6↔T7 puede quedar desfasado: nada exige que sea generado por el test o comparado con la salida real. | En T6: el test compara el fixture con lo que produce `saveReview` (o lo regenera); T7 lo importa de `tests/review/fixtures/`. |
| M-3 | Menor | T12 dice errores por fila «traducidos» pero depende solo de T5/T6; el texto viene de T13 (`plan.md:50` los pone en paralelo). T13 «Test primero: falla por claves ausentes» solo falla si el test de paridad conoce las claves nuevas. | T12 dependa de T13 o devuelva códigos y T11 los traduzca; T13: añadir test que exija las claves usadas. |
| M-4 | Menor | REQ-010-04: si el desglose real se vacía, el `vat_rate` fijado por el servidor vuelve a ser editable; no dice qué valor y confianza conserva. | Añadir CA: al vaciarse el desglose, `vat_rate` conserva el último valor y su confianza. |
| M-5 | Menor | REQ-010-28 compara «incluido el cubo derivado» con lo vigente: si en el mismo envío se edita `net_amount`, la fila derivada del formulario trae el neto antiguo. | Declarar que la comparación usa el estado previo a la petición para el cubo derivado. |
| M-6 | Menor | Objetivo (`spec.md:9`): «deja de dar `fail` solo por ser mixta». Con REQ-010-20 el proveedor `local` sigue dejando `vat_rate` en `fail` hasta que una persona corrige. | Reformular: «llega a revisión y se corrige sin falso `fail` tras guardar». |
| M-7 | Menor | Texto obsoleto sobre la 011: `plan.md:61` y la fila de `spec.md` (Diferencias) dicen «011: 17 reglas, REQ-011-19»; la 011 ya no fija 17 (`011/spec.md:190`). | Actualizar a «011 condicional: v3 con 19 si aterriza después; v2 con 17 si aterrizara antes» o remitir a D13 de la 011. |

## 3. Cambios mínimos para «Apto para aprobar»
1. M-1 (reordenar T3/T4 y acotar el bloqueo; idealmente decidir D13 antes de aprobar).
2. M-2, M-3, M-7 en la misma edición; M-4, M-5, M-6 opcionales (Menores).

## 4. Coordinación 010↔011 (`VALIDATION_SCHEMA_VERSION`)
- **Coherente (Verified):** 010 (`spec.md` REQ-010-11, Diferencias) y 011 (`REQ-011-19`, D13 en `011/spec.md:190,318`) proponen lo mismo: 010 primero (v2, 13 reglas), 011 después (v3, 19), lector por versión con su propio recuento. 011 T5 depende de D13 (`011/tasks.md:39`, plan P4). Ambas listan los mismos archivos compartidos (`schema.ts`, `RULE_CODES`, `lib/server/validation.ts`, `fixtures.mts`, `datos.spec.ts`).
- **T4 de la 010:** bloqueada en `tasks.md:78,85`, pero el bloqueo es insuficiente (M-1) y 010 solo trata «a la inversa» de pasada; 011 no describe el caso inverso con precisión.
- **Unknown:** si Vidal fija un orden distinto; no se revisó el resto de la 011 fuera de esta parte.

## 5. Matriz REQ → tarea (implementa / prueba)

| REQ | Impl. | Prueba/rev. |
|---|---|---|
| 01, 02, 05 | T2 | T10 |
| 03 | T3 | T8, T11 |
| 04 | T3, T6, T11 | T14 |
| 06–10, 12 | T3 | — |
| 11 | T4 | T10 |
| 13 | T11 | T14 |
| 14 | T5, T12 | — |
| 15 | T6 | T14 |
| 16, 17 | T6, T7 | T14, T15 |
| 18 | T7 (comportamiento existente en la base) | T6 |
| 19 | T8 | T14 |
| 20, 21 | T9 (21 también T10) | — |
| 22 | T7 | T15 |
| 23 | T3, T6, T8 | T15 |
| 24 | T12 | T15 |
| 25 | T13 | — |
| 26 | T11, T12 | T14 |
| 27 | T5, T11, T12 | — |
| 28 | T5, T6 | T7 |

**Huérfanos:** ninguno. **Dependencias circulares:** ninguna (T11↔T12 resuelto; M-1 es orden imposible, no ciclo). **Revisor = implementador:** ninguno. **>10 tareas por fase:** no (10 + 7).

## 6. Unknown
- Contenido completo de `tests/i18n/catalogos.test.ts` (solo comprobé que no recorre `RULE_CODES`).
- Comportamiento de Zod 4 con `.optional()` en `strictObject` (T2 debe probarlo con un fixture v1).
- Si Vidal acepta D14 (PR único, 17 tareas), D7, D13.
- Ningún test, lint ni build se ejecutó.

---
© 2026 VIDAL ECOSYSTEM.
