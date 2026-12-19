# Plan · Spec 010 · IVA mixto y líneas editables

Estado: **Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal** (D1–D15 sin decidir). Sin implementar. Agente: `architect`.

Rama: `feat/010-iva-mixto-y-lineas-editables`. **Un único PR para toda la spec** (D14, propuesta): la Fase 1 se cierra con revisión independiente y CI en verde pero sin merge; `main` solo cambia al fusionar la Fase 2, con orden de Vidal. Motivo: las validaciones v2 de la Fase 1 ya emiten `vat_breakdown` y `lines_total`, y sus textos `reglas.*` (T13) son de la Fase 2; con PR por fase `main` quedaría con códigos sin texto (N-4). Alternativa descartada: mover esos textos a la Fase 1 (11 tareas, supera el máximo de 10).

## Por qué dos fases
La spec toca esquema, reglas, correcciones, servicio, CSV, proveedor, interfaz, i18n, accesibilidad y e2e: no cabe en 10 tareas. Cada fase deja la rama con tests en verde (`main` solo cambia al fusionar el PR único).

| Fase | Contenido | Tareas |
|---|---|---|
| 1 · Datos y reglas | Esquema `vat_breakdown`, reglas y validación v1/v2, parseo y normalización de correcciones, servicio de revisión, CSV, proveedor `local`/simulado, test RLS con base v1, doble e2e | T1–T10 |
| 2 · Pantalla | Formulario de líneas y desglose, Server Action, i18n DE/EN/ES, e2e con teclado y accesibilidad, revisión final, aceptación, cierre | T11–T17 |

Tras la Fase 1 el servidor ya acepta líneas y desglose (probado con dobles y RLS) pero la pantalla no los ofrece; los documentos v1 y su CSV no cambian salvo la columna final. Los fixtures v2 de T10 llevan las reglas nuevas solo en `ok` (no se pintan); los avisos y errores con su texto se prueban en T14, tras T13.

## Pantallas (Fase 2)
| Ruta | Cambio | Roles |
|---|---|---|
| `/panel/[id]/revision/[docId]` | Tabla de líneas (descripción, cantidad, importe) y tabla de desglose (tipo, neto, IVA) dentro del formulario; `vat_rate` de solo lectura con desglose real; Añadir/Quitar con JS | Propietario, editor, revisor |
| `/panel/[id]/revision` | Sin cambios de diseño; debe seguir leyendo validaciones v1 y v2 | Miembros |
| `/api/exports/[id]/csv` | Columna final `iva_desglose` | Propietario y editor |

## Base de datos
**Sin migración** (REQ-010-22, D12). `extracted`, `reviewed` y `validation` son `jsonb`. La compatibilidad con documentos v1 la resuelve el servidor (REQ-010-28). T7 añade un test RLS con base v1 para demostrarlo; si fallara, se para y se pregunta a Vidal.

## Código
| Archivo | Contenido | Tarea |
|---|---|---|
| `lib/ai/schema.ts` | `vat_breakdown` opcional, `SCHEMA_VERSION` 2, línea con importe negativo, `doubtfulFields` | T2 |
| `lib/validation/breakdown.ts` (nuevo), `tests/validation/purity.test.ts` (nuevo si no existe) | Desglose real/derivado, canonización, coherencia, funciones puras; test de importaciones de `lib/validation/` | T3 |
| `lib/validation/rules.ts`, `schema.ts`, `amounts.ts` | T3: reglas `vat_rate`, `vat_amount`, `vat_breakdown`, `lines_total`, ampliación de `RULE_CODES`, nombres de campo y tipos. T4: `validationResult` como unión v1\|v2 con recuento por versión, `ValidationResult` como unión y `validationWriteSchema` (v2 estricto) | T3, T4 |
| `lib/review/corrections.ts` | Parseo de `lines.<i>.*` y `vat_breakdown.<i>.*`, centinelas, equivalencia `null ≡ [] ≡ ausente`, comparación con lo vigente | T5 (ámbito sin asignar, ver abajo) |
| `lib/server/review.ts`, `lib/server/validation.ts` | Conservar el objeto vigente si no hay cambio, `vat_rate` fijado con su confianza, recálculo, escritura v2, fixture compartido del `reviewed` real | T6 |
| `lib/export/csv.ts` (ámbito sin asignar), `lib/server/exports.ts` | `iva_desglose` | T8 |
| `lib/ai/providers/local.ts`, `simulated.ts`, `tests/eval/` | No escriben cubo con un solo tipo; sin tipo ni desglose con ≥ 2 tipos; casos mixtos | T9 |
| `app/(app)/panel/[id]/revision/[docId]/*`, `actions.ts` | Formulario y acción | T11, T12 |
| `messages/{es,de,en}.json` (ámbito sin asignar) | Textos nuevos, incluidos `reglas.vat_breakdown` y `reglas.lines_total` | T13 |

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Esquema v1/v2, reglas y casos límite, correcciones, servicio de revisión con dobles, CSV, proveedor y eval |
| RLS | `review_document` con base v1 y el fixture compartido de T6 (el `reviewed` real de `saveReview`): no audita `vat_breakdown` ni `lines`; caso de contraste que sí audita; solo `{"fields":["lines"]}` al cambiar una descripción; no miembro; versión antigua |
| E2E (Playwright) | Factura mixta, edición con teclado, conflicto, CSV, accesibilidad; doble de Supabase alineado antes |
| Aceptación | En el PC de Vidal: una factura mixta de datos inventados, de la subida al CSV |

## Orden y dependencias
Fase 1: T2 → T3 → T4 (T3 amplía `RULE_CODES` y tipos para que compile; T4 solo la unión de lectura y la escritura estricta); T5 de T2 y T3; T6 de T4 y T5; T7 de T6 (usa su fixture); T8 de T3; T9 de T2; T10 de T4.
Fase 2: T13 (textos) primero, sin dependencias; T12 (acción) de T5, T6 y T13; T11 (formulario) de T12 y T13; T14 de T11; T15 de todo; T16 y T17 al final. Se elimina el ciclo T11↔T12: la acción va antes que el formulario.

## Ámbitos fuera de `AGENTS.md` (pedir reparto; no se decide aquí)
| Tarea | Archivo | Agente propuesto | Problema |
|---|---|---|---|
| T5 | `lib/review/corrections.ts` | `validation` | `AGENTS.md` da a `validation` solo `lib/validation/**` |
| T8 | `lib/export/csv.ts` | `api` | `api` tiene `app/api/**` y `lib/server/**`; `lib/export/` no figura |
| T13 | `messages/*.json` | `ui` | `ui` tiene `app/(app)/**` y `components/**`; los catálogos no figuran |
| T15 | `docs/qa/` | `security` | `security` entrega `docs/SECURITY.md` |

## Coordinación con la spec 011 (pendiente, no resuelta)
Ambas specs amplían el resultado de validación. Decisión D15 (coincide con la D13 de la spec 011), Propuesta: 010 primero en v2 con 13 reglas; 011 después en v3 con 19 reglas y lector por versión. Con ese orden no se bloquea ninguna tarea. Si Vidal elige el inverso (011 en v2 con 17; 010 en v3 con 19), cambian la versión y el recuento en T3, T4, T6, T7 (si su fixture lleva `validation`) y T10; T2, T5, T8, T9 y la Fase 2 no se ven afectadas.

## Reglas del proceso
- TDD en cada tarea: el test que falla se commitea antes que el código.
- Quien implementa no revisa: cada tarea indica su revisor independiente y el cierre de fase no lo reasigna. `security` no aprueba sus propios cambios.
- Sin cambios en `supabase/migrations/` (comprobación al cierre de cada fase).
- Sin IA ni servicios externos; datos de prueba inventados (ADR-0014).

## Despliegue
Ninguno. Vidal decide cuándo y si publica.

---
© 2026 VIDAL ECOSYSTEM.
