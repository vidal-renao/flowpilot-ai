# QA de cierres · Spec 010 · IVA mixto y líneas editables

- **Revisor:** segundo revisor independiente (`qa` + `security`). No redactó la spec ni hizo la primera QA.
- **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013` (sin cambiar de rama, sin commit).
- **Alcance:** comprobar que los cierres de la tabla «Hallazgos de QA» de `spec.md:273-293` son reales. Solo lectura: no se ejecutó ningún test ni se tocó código, spec, plan ni tareas.
- **Leído:** `qa-especificacion.md`, `spec.md` (revisada), `plan.md`, `tasks.md`, `lib/ai/schema.ts`, `lib/validation/{schema,rules,amounts}.ts`, `lib/review/corrections.ts`, `lib/server/{review,validation}.ts`, `lib/export/csv.ts`, `lib/ai/providers/{local,simulated}.ts`, `app/(app)/panel/[id]/revision/{page,actions}.ts(x)`, `.../[docId]/page.tsx`, migraciones `motivo_aprobacion`, `retention_purge`, `validation`, `workspaces_memberships`, `tests/e2e/stub/supabase-stub.mts`, `AGENTS.md`.
- **Etiquetas:** **Verified** = comprobado por mí en el código o SQL. **Unknown** = no comprobado.

## Veredicto: **Apto con cambios**

Los 3 Bloqueantes de la primera QA (B1, B2, B3) quedan resueltos en lo esencial y no hay «cierres falsos». Pero el cierre de B3 no está completo (queda un camino que sí audita y apaga la duda en un documento v1) y la revisión encuentra **5 hallazgos Mayores nuevos**, entre ellos un solapamiento de revisores que rompe la regla de independencia y un hueco de i18n entre fases. Ninguno es Bloqueante, pero los Mayores deben corregirse antes de pedir la aprobación a Vidal.

## 1. Hallazgo de la primera QA → estado real

| Hallazgo | Estado real | Evidencia y razón |
|---|---|---|
| B1 · v1 con nulos | **Cerrado** | REQ-010-06 (`spec.md:75-78`) da `ok` con cabecera permitida **o** desglose real, y es equivalente a `rules.ts:141` para v1 (Verified). REQ-010-07 (`:80`) conserva «la lógica actual» sin desglose real: `rules.ts:142` da `fail` con cualquier nulo, igual que hoy. REQ-010-03 (`:60-62`) define «desglose real» = lista no vacía y exige la tabla de regresión con `vat_rate` presente y `vat_amount` null. EARS correcto (WHILE + SHALL). Verifiqué la aritmética del caso 86,20/86,40 (1000×8,1 % = 81,00; 200×2,6 % = 5,20). |
| B2 · opcional u obligatorio | **Cerrado** | REQ-010-01 (`:50-54`) y D10 (`:239`): `.optional()` al leer, siempre escrito en v2, tres estados vacíos equivalentes. Verified que el esquema es `strictObject` (`schema.ts:22`) y que `effectiveInvoice` y `runValidation` lo reutilizan (`corrections.ts:97`, `validation.ts:220`), así que un campo requerido sí habría roto los v1. Con `.optional()` y `JSON.stringify` la clave ausente no viaja al RPC. Ver N-6 (el «equivalente» no llega a REQ-010-28). |
| B3 · audit y confianza en v1 | **Cerrado parcial** | Lo central es correcto (ver §2.1), pero quedan N-1 y N-2. |
| M1 · cabecera/desglose | **Cerrado parcial** | REQ-010-04 y REQ-010-09 (`:64-68, :89-91`) cubren los tres casos pedidos. Falta decir con qué **confianza** fija el servidor `vat_rate` (N-7), y el efecto en documentos del proveedor `local` (N-3). |
| M2 · confianza 1 en filas no tocadas | **Cerrado** | REQ-010-28 (`:140-144`): confianza 1 solo si el grupo cambió; test «reenviar con confianza 0,6 mantiene `low_confidence`». Verified que hoy `applyCorrections` solo toca las 11 claves de cabecera (`corrections.ts:79-84`), así que `lines` conserva su confianza si el servicio no la reescribe. Ver N-1 para la excepción. |
| M3 · formulario, centinelas, topes | **Cerrado parcial** | REQ-010-27 (`:134-138`) fija claves, rangos 0–49 y 0–3, centinela y rechazo de índices fuera de rango. Pero «clave desconocida» es ambiguo (N-5) y no define `null` frente a `[]` en `lines` (N-1). |
| M4 · lectores v1+v2 | **Cerrado parcial** | REQ-010-11 (`:98-103`) exige una unión v1\|v2 y escritura v2, pero no dice que `validationResult` **conserve su nombre** como esquema de lectura, y ninguna tarea de Fase 1 toca `revision/page.tsx:40` ni `[docId]/page.tsx` (N-9). Verified que `RULE_CODES` ampliado hace que `actions.ts:48` acepte los códigos nuevos sin cambios. `skipped` (D11) correctamente declarado y recogido en la tabla de decisiones. |
| M5 · `completeVatRate` y «%» falsos | **Cerrado** (diseño discutible, N-3) | REQ-010-20 (`:153-158`) anula `completeVatRate` con ≥ 2 tipos y excluye líneas de descuento. Verified: 470 × 8,1 % = 38,07; 38,07 / 1000 = 3,807 %, dentro de ±0,05 de 3,8 (`local.ts:431-436`), así que el caso 530 al 0 % + 470 al 8,1 % es real. Los 3 fixtures nuevos son comprobables. |
| M6 · `amount` unitario o total | **Cerrado** | D13 (`:242`), R10 y REQ-010-05 CA. Verified `local.ts:388-392` (importe tal cual). Sigue siendo una asunción: Unknown si hay facturas con precio unitario. |
| M7 · EARS | **Cerrado parcial** | REQ-010-03, 13, 16, 24 y 04 ya son WHILE/WHEN/IF correctos. REQ-010-22 sigue en la lista como «restricción de proceso» (aceptable, con comprobación `git diff`). REQ-010-25 es ubicuo pero contradice el plan (N-4). REQ-010-12 cita un test de importaciones que no he encontrado (N-10). |
| m1 · cuatro cubos | **Cerrado** | REQ-010-07 CA (`:83`). 4 × 0,04 = 0,16 > 0,05 → `fail`. |
| m2 · notas de crédito | **Cerrado** | Alcance (`:17`) y REQ-010-05. |
| m3 · doble e2e | **Cerrado** | R12 (`:266`) y T10. Verified `supabase-stub.mts:275-278` compara el campo entero con `JSON.stringify`. |
| m4 · importadores del CSV | **Cerrado** | REQ-010-19 CA (`:150`), con Unknown honesto. |
| m5 · logs y errores por índice | **Cerrado parcial** | REQ-010-23 (`:170`) pide espiar logs en revisión, CSV y validación, pero solo T6 lleva el espía (N-11). |
| m6 · D9 y numeración | **Cerrado** | D9 (`:238`). Verified que `docs/adr/` llega a 0015. |
| m7 · citas H1/H3 | **Cerrado** | Verified: `schema.ts:31` es `vat_amount`; `amounts.ts` ocupa 15 líneas (`:8-15` en la spec). |
| m8 · casos límite | **Cerrado** | Los ocho casos están en `spec.md:186-214`. |

Resumen: 12 Cerrado, 6 Cerrado parcial, 0 No cerrado, 0 Cierre falso.

## 2. Verificación con código real

### 2.1 B3: `review_document` + `applyCorrections` y un caso concreto

**Verified (SQL, `20261208120000_motivo_aprobacion.sql:61-71`).** `v_fields` recorre solo las claves de `p_reviewed` y compara `p_reviewed -> k -> 'value'` con `v_base -> k -> 'value'`. `v_base` es `coalesce(reviewed, extracted)`. Si `p_reviewed` no trae `vat_breakdown`, nunca se audita; si lo trae como `{value:null,…}` frente a una base v1 sin la clave, el lado derecho es `NULL` SQL y `IS DISTINCT FROM` da verdadero. Eso confirma el riesgo de B3. Además `reviewed = coalesce(p_reviewed, d.reviewed)` (`:74`) **reemplaza** el objeto entero, así que el servicio debe devolver todas las claves vigentes.

**Verified (código).** `saveReview` envía `fixed = applyCorrections(base, values)` (`review.ts:181, 201`), y `base` sale de `effectiveInvoice`, que ya quita los metadatos (`corrections.ts:88-91`). `applyCorrections` hace `{...base}` y `invoiceExtraction.parse`, de modo que con `vat_breakdown` opcional no aparece la clave en un v1.

**Caso concreto, documento v1 sin tocar nada.** `extracted` v1 con 12 campos; la persona solo pulsa Guardar. El formulario manda las 11 cabeceras (confianza 1) y, con REQ-010-27, `lines_present=1` y `vat_breakdown_present=1` con la fila derivada (REQ-010-13). El servicio compara con lo vigente (incluido el cubo derivado), concluye «sin cambios» y deja `fixed` sin clave `vat_breakdown` y con `lines` tal como estaba. El SQL compara los `value` de las 11 cabeceras (iguales), y de `lines` (iguales) → `fields = []` → no se crea `document.corrected`. **Verified por lectura que REQ-010-28 evita el fallo de B3 si se implementa como dice.**

**Caso concreto, documento v1 del proveedor `local` sin líneas legibles.** `readLines` devuelve `none()` (`local.ts:392`: `value:null, confidence:0`). La persona solo cambia `supplier_name`. El formulario envía `lines_present=1` y cero filas. REQ-010-27 CA dice «con centinela y todas las filas vacías, se guarda lista vacía» → `[]` frente a `null`. REQ-010-28 no declara `null ≡ []` para `lines` (solo lo hace REQ-010-01 para `vat_breakdown`). Resultado: `lines` pasa a `{value:[], confidence:1}`, el SQL lo marca como cambiado (`'[]'` distinto de `'null'`), el audit lleva `fields:["lines","supplier_name"]` y se apaga el `low_confidence` de `lines` sin que nadie lo corrigiera. Es exactamente lo que B3 y M2 querían evitar. → **N-1**.

**Otro punto, el test RLS de T7.** El test RLS solo puede probar lo que hace el SQL con un `p_reviewed` dado. Si envía un `p_reviewed` sin `vat_breakdown`, «no audita `vat_breakdown`» es una tautología; la garantía real depende de lo que construye `saveReview`, que T6 prueba con un `ReviewStore` doble que no ejecuta el SQL. Además el «si falla por la base, parar y preguntar (D12)» es inalcanzable: el SQL no cambia. → **N-2**.

### 2.2 B1, lector v1|v2 y consumidores de `validation`

- Verified: lectores de `validationResult` en `revision/page.tsx:40`, `[docId]/page.tsx` (línea 75-76 citada por la spec), `lib/server/validation.ts:228`, `actions.ts:13,48` (solo `RULE_CODES`), `tests/e2e/datos.spec.ts:8`, `tests/rls/validation.test.ts:67` y `retention.test.ts:23` (usan `rules: []` sin parsear con Zod).
- Verified: el SQL no parsea el esquema de `validation`; solo lee `p_validation -> 'rules'` y `code/status` (`motivo_aprobacion.sql:50-52`), así que añadir dos códigos no rompe la base.
- Verified: `[docId]/page.tsx:130-157` pinta las reglas no `ok` con `reglas.<code>.<status>`; si falta la clave i18n, falla la pantalla (ver N-4).
- Verified: `auto_approvable` solo se escribe, nunca se lee fuera del esquema (grep en `app/`, `lib/`, `supabase/`); que `lines_total` en `warn` lo ponga en `false` en muchas facturas no tiene efecto hoy. Unknown si alguna spec posterior (014, flujo de aprobación) lo usará.
- Verified: `lib/server/validation.ts:41` escribe `schema_version: VALIDATION_SCHEMA_VERSION` en el caso `skipped`; al subir la constante a 2, `skipped` seguirá «ilegible» como hoy (D11 correcto), pero la spec debería decir que el `skipped` nuevo lleva versión 2.

### 2.3 Purga de `reviewed`

Verified: `retention_purge.sql:147` pone `reviewed = null` (junto con `extracted`, `validation`, `confidence`) en documentos terminales pasados de plazo, así que descripciones de línea y desglose se borran con el resto. Sin tabla nueva, sin hallazgo. Unknown: no leí el resto de la función (candidatos de ejecución, auditoría).

### 2.4 Seguridad y nDSG

- **Permisos en servidor.** Verified: `review_document` exige `actor_role(...) is not null` (`:42-44`) y roles `owner|editor|reviewer` (`workspaces_memberships.sql:15`): «mismos roles que la cabecera» se cumple por construcción. `requireUser` en la acción se pide en REQ-010-24 (T12, Fase 2).
- **Concurrencia.** Verified: `for update` + `review_version` (`:38-47`); la lectura del servicio no está bloqueada, pero cualquier cambio entre la lectura y el RPC cambia la versión → `conflict`. Sin hallazgo.
- **Valores en audit y logs.** Verified: `details` solo lleva nombres de claves (`:83-86`). Los `console.error` existentes (`review.ts:215`, `validation.ts:222,237`) no llevan valores. Falta el espía automático en CSV y validación (N-11).
- **CSV.** Verified: `neutralize` mira `= + - @` (`csv.ts:40`); `iva_desglose` empieza por dígito. Sin hallazgo. Una descripción de línea no se exporta.
- **nDSG.** Descripciones de línea con datos personales: quedan bajo la retención de 90 días y se borran con la purga (arriba); embedding local (ADR-0012). Sin hallazgo.

## 3. Hallazgos nuevos

| # | Sev. | Hallazgo | Cambio concreto |
|---|---|---|---|
| N-1 | **Mayor** | `lines` con `value:null` (caso habitual del proveedor `local`, `local.ts:392`) frente a `[]` del formulario con centinela: REQ-010-27 y REQ-010-28 no coinciden. Primer guardado de esos documentos = `lines` en el audit y `low_confidence` apagado. Además REQ-010-28 dice «incluir en `reviewed` solo si difiere», imposible para `lines`, que el esquema exige (`schema.ts:34`). | Añadir a REQ-010-28: «`null`, `[]` y ausencia son equivalentes en `lines` y `vat_breakdown`; si el valor normalizado es equivalente al vigente, se conserva el objeto vigente (valor y confianza)». Cambiar «incluir» por «conservar el vigente». CA con `lines` = `{null, 0}` + centinela sin filas → `reviewed.lines` idéntico, `fields` sin `lines`, `low_confidence` intacto. |
| N-2 | **Mayor** | La evidencia de B3 en T7 es tautológica y D12 inalcanzable: el SQL no cambia y el test RLS recibe el `p_reviewed` que escribe el propio test. | En T6, test que serialice el `reviewed` real que produce `saveReview` para una base v1 y compruebe que no tiene `vat_breakdown` y que `lines` es igual por valor y confianza. En T7, usar como entrada ese mismo JSON (fixture compartido) además del caso de contraste que **sí** audita `vat_breakdown` con base v1. Reformular D12: la condición de parada es que ese par de tests falle. |
| N-3 | **Mayor** | REQ-010-20: con un solo tipo el proveedor `local` escribe un cubo **persistido** (y REQ-010-21 lo mismo para `simulated`). Eso mete a todos los documentos nuevos de un solo tipo en modo «desglose real»: `vat_rate` de cabecera pasa a solo lectura (REQ-010-04) y corregir `net_amount` o `vat_amount` en cabecera deja el cubo desfasado → `vat_amount` y `vat_breakdown` en `fail`, y hay que corregir en dos sitios. Contradice «los documentos con un solo tipo siguen funcionando» (`spec.md:9`) y el propio REQ-010-03 (el cubo único se deriva en memoria, no se guarda). | Que los proveedores **no** escriban cubo con un solo tipo: `vat_breakdown` `null` y el cubo derivado en memoria (REQ-010-03). El proveedor solo escribe `null` con ≥ 2 tipos (confianza 0). `simulated` igual, y un fixture mixto aparte para e2e. Si se mantiene el cubo, dar a REQ-010-04 una excepción para un solo cubo (cabecera editable) y una regla de sincronización. Decisión de Vidal (D7). |
| N-4 | **Mayor** | Entre fases, `main` queda incoherente: T3/T4/T6 (Fase 1) escriben validaciones v2 con los códigos `vat_breakdown` y `lines_total` y `[docId]/page.tsx:130-157` los pinta con `reglas.<code>.<status>`; T13 (textos DE/EN/ES) es de la Fase 2. REQ-010-25 dice «desde el primer commit que los use» y `plan.md:15` afirma que cada fase deja `main` coherente. Verified que el catálogo `reglas` hoy no tiene esas claves (la spec no las lista como existentes). | Mover a Fase 1 la parte de T13 de `reglas.*` y `campos.vat_breakdown` (tarea `ui`, antes de T6), o fusionar en un solo PR sin merge intermedio. Anotarlo en `plan.md`. |
| N-5 | **Mayor** | **Independencia del revisor rota en el cierre de fase.** Cada tarea nombra un «Revisa», pero `tasks.md:81` reasigna: `security` revisa T2–T4 y T8, y `qa` revisa T5–T7 y T9–T10. T10 la implementa `qa` (`tasks.md:79`) y el cierre se la asigna otra vez a `qa`; además contradice el «Revisa» por tarea (T5–T7, T9, T10 → `security`; T2–T4, T8 → `qa`). | Eliminar la reasignación y dejar que el cierre de fase solo consolide los «Revisa» por tarea; o corregirla de modo que T10 la revise `security`. Documentar quién revisa T15 (`qa`, ya indicado) sin que `qa` haya implementado T14. |
| N-6 | Menor | La equivalencia `ausente = null = []` de REQ-010-01 no se traslada a REQ-010-28 (que solo canoniza el orden). En SQL `null` y `[]` son distintos. | Incluir en el CA de REQ-010-28 «`[]` frente a `null`/ausente = sin cambio» (cubre N-1 para `vat_breakdown`). |
| N-7 | Menor | REQ-010-04 no dice con qué confianza guarda el servidor el `vat_rate` fijado. Si hereda confianza baja, `low_confidence` seguiría avisando de un valor ya confirmado por el desglose. | Fijar: confianza 1 cuando lo calcula el servidor desde un desglose editado, y conservar la vigente si el desglose no cambió. |
| N-8 | Menor | Si la persona elimina la fila derivada de un v1 (grupo con centinela y 0 filas), difiere del cubo derivado → se guardaría `[]` con confianza 1 y se auditaría `vat_breakdown`, aunque semánticamente no cambia nada. | Cubrirlo en REQ-010-28: «vaciar el grupo cuando solo existía el cubo derivado» = sin cambio, o decidir que sí es un cambio explícito y documentarlo. |
| N-9 | Menor | Falta nombrar el esquema de lectura: REQ-010-11 dice «único esquema de lectura» pero no que `validationResult` (usado en `revision/page.tsx:40` y `[docId]/page.tsx`) pase a ser esa unión, y T4 no lista esas páginas. | En T4 y REQ-010-11: «`validationResult` pasa a ser la unión v1\|v2; las páginas no cambian de importación»; nombrar `validationWriteSchema` (v2 estricto) para `validation.ts:228`. |
| N-10 | Menor | REQ-010-12 CA y T3 «Hecho» citan «el test de importaciones de `lib/validation/`», que no he encontrado (búsqueda en `tests/` por lecturas de ficheros e imports de `lib/validation`; el único test de ese estilo es el de SDK de IA en `tests/unit/ai-extraction.test.ts:102`). Unknown si existe con otro nombre. | Crear ese test en T3 (recorre `lib/validation/` y prohíbe imports de red/IA/base) en lugar de citar uno existente. |
| N-11 | Menor | REQ-010-23: el espía de logs solo está en T6; CSV (T8) y validación (T3/T4) no lo llevan. | Añadir el espía a T8 y T3. |
| N-12 | Menor | REQ-010-27 «clave desconocida → rechazar la petición entera» chocaría con los campos ocultos que ya viajan (`confirmed`, `approveReason`, ids, `intent`, `category`) si se aplica a todo el `FormData`. Verified que hoy `actions.ts:55-60` solo recoge las 11 claves de cabecera. | Acotar: «clave desconocida **con prefijo** `lines.` o `vat_breakdown.`». |
| N-13 | Menor | **Plan/tareas.** (a) REQ-010-26 (a11y) solo figura en T14 (el test); la implementación en T11/T12 no lo lista como «Cubre». (b) T11 usa textos de T13 pero se declara «en paralelo»; T11 necesita la acción de T12 y T12 depende de T11 (ciclo). (c) `plan.md` suma 17 tareas en un solo plan; el prompt maestro dice «máximo 10 tareas por plan, divide en fases»: Unknown si Vidal lo acepta como dos fases de un plan. (d) Agentes fuera de su ámbito de `AGENTS.md` sin señalarlo: `validation` en `lib/review/corrections.ts` (T5), `api` en `lib/export/csv.ts` (T8), `ui` en `messages/*.json` (T13), `security` escribiendo `docs/qa/` (T15). | (a) Añadir REQ-010-26 a T11 y T12. (b) T13 antes de T11; T11+T12 como una sola tarea `ui` o T12 primero. (c) Preguntar a Vidal o dividir en `plan-fase-1.md`/`plan-fase-2.md`. (d) Señalarlo en `plan.md` como excepción propuesta. |

## 4. Matriz REQ → tarea

«Impl.» = quien lo construye; «Test/rev.» = otras tareas que lo comprueban.

| REQ | Impl. | Test/rev. | Observación |
|---|---|---|---|
| 010-01 | T2 | T10 | |
| 010-02 | T2 | T6, T7 | CA «sin backfill» solo se comprueba con el `git diff` de cierre |
| 010-03 | T3 | T8, T11 | |
| 010-04 | T3 (regla), T6 (servidor), T11 (pantalla) | T14 | N-3, N-7 |
| 010-05 | T2 | | |
| 010-06 | T3 | | |
| 010-07 | T3 | | |
| 010-08 | T3 | | Solo tests existentes |
| 010-09 | T3 | | |
| 010-10 | T3 | | |
| 010-11 | T4 | T6, T10, T12 | N-9 |
| 010-12 | T3 | | N-10: el test citado no existe |
| 010-13 | T11 | T14 | |
| 010-14 | T5, T12 | | |
| 010-15 | T6 | T14 | |
| 010-16 | T6, T7 | T15 | |
| 010-17 | T6, T7 | T14 | |
| 010-18 | T7 | T6 | N-2 |
| 010-19 | T8 | T14 | |
| 010-20 | T9 | | N-3 |
| 010-21 | T9, T10 | T2 | |
| 010-22 | T7 | T15 | Restricción de proceso |
| 010-23 | T6 | T15 | N-11 |
| 010-24 | T12 | T15 | |
| 010-25 | T13 | | N-4 (desfase de fase) |
| 010-26 | **ninguna** (solo T14 lo prueba) | T14 | **Huérfano de implementación** (N-13a) |
| 010-27 | T5, T11, T12 | | N-12 |
| 010-28 | T5, T6 | T7 | N-1, N-6, N-8 |

**Huérfanos:** REQ-010-26 (sin tarea de implementación). **Parciales:** REQ-010-12 (test inexistente), REQ-010-23 (espía solo en T6). Ningún REQ sin ninguna tarea.

**Tamaño y orden.** Fase 1 = 10 tareas (T1–T10), Fase 2 = 7 (T11–T17): cumple «≤ 10 por fase». Dependencias de Fase 1 viables (T2 → T3 → T4; T5 de T2 y T3; T6 de T4 y T5; T7 de T6; T8 de T3; T9 de T2; T10 de T4); T7 en realidad solo necesitaría T6 para el fixture de N-2. Cada tarea trae agente, «Test primero», archivos y «Hecho». Los archivos existentes citados existen (Verified con `ls`: `tests/export/*`, `tests/ai/local-provider.test.ts`, `tests/eval/cases.json`, `tests/e2e/*`, `tests/review/revision-action.test.ts`, `docs/adr/0011-*`, `docs/adr/0015-*`); los nuevos son `lib/validation/breakdown.ts` y `tests/validation/breakdown.test.ts`.

## 5. Cambios mínimos para pasar a «Apto para aprobar»

1. N-1 + N-6 + N-8: equivalencia `null ≡ [] ≡ ausente` y «conservar el vigente» en REQ-010-28, con CA de `lines = {null, 0}`.
2. N-2: fixture compartido entre T6 y T7 y nueva condición de parada de D12.
3. N-3: decisión de Vidal sobre el cubo único del proveedor (recomendado: no escribirlo).
4. N-4: mover los textos `reglas.*` a Fase 1 o un solo PR.
5. N-5: corregir el cierre de Fase 1 de `tasks.md:81`.
6. Menores N-7, N-9 a N-13 en la misma pasada de edición.

## 6. Qué no pude comprobar (Unknown)

- Si el catálogo `messages/*.json` ya incluye claves `reglas.vat_breakdown` / `lines_total` (la spec dice que se crean en T13; no abrí los JSON).
- Si existe un test de importaciones de `lib/validation/` con otro nombre (N-10).
- Contenido de `tests/e2e/stub/fixtures.mts`, `tests/rls/review-export.test.ts` y del resto de `retention_purge.sql` más allá de las líneas citadas.
- Comportamiento real de Zod 4 con `.optional()` dentro de `strictObject` en `parse` (aquí razonado, no ejecutado); T2 debe probarlo con el fixture v1.
- Ningún test, lint ni build se ejecutó.

---
© 2026 VIDAL ECOSYSTEM.
