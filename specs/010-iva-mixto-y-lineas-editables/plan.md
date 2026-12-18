# Plan · Spec 010 · IVA mixto y líneas editables

Estado: **Borrador, pendiente de aprobación de Vidal** (spec revisada tras QA; D1–D13 sin decidir). Sin implementar. Agente: `architect`.

Rama: `feat/010-iva-mixto-y-lineas-editables`. Un PR por fase (Fase 1 y Fase 2), con CI en verde, revisión independiente y sin merge ni despliegue sin orden de Vidal (propuesta; Vidal puede preferir un solo PR).

## Por qué dos fases
La spec toca esquema, reglas, correcciones, servicio, CSV, proveedor, interfaz, i18n, accesibilidad y e2e: no cabe en 10 tareas. Cada fase deja `main` coherente y con tests en verde.

| Fase | Contenido | Tareas |
|---|---|---|
| 1 · Datos y reglas | Esquema `vat_breakdown`, reglas y validación v1/v2, parseo y normalización de correcciones, servicio de revisión, CSV, proveedor `local`/simulado, test RLS con base v1, doble e2e | T1–T10 |
| 2 · Pantalla | Formulario de líneas y desglose, Server Action, i18n DE/EN/ES, e2e con teclado y accesibilidad, revisión final, aceptación, cierre | T11–T17 |

Tras la Fase 1 el servidor ya acepta líneas y desglose (probado con dobles y RLS) pero la pantalla no los ofrece; los documentos v1 y su CSV no cambian salvo la columna final.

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
| `lib/validation/breakdown.ts` (nuevo) | Desglose real/derivado, canonización, coherencia, funciones puras | T3 |
| `lib/validation/rules.ts`, `schema.ts`, `amounts.ts` | Reglas `vat_rate`, `vat_amount`, `vat_breakdown`, `lines_total`; esquema de validación v1\|v2 | T3, T4 |
| `lib/review/corrections.ts` | Parseo de `lines.<i>.*` y `vat_breakdown.<i>.*`, centinelas, comparación con lo vigente | T5 |
| `lib/server/review.ts`, `lib/server/validation.ts` | Normalización, no persistir sin cambio, recálculo, escritura v2 | T6 |
| `lib/export/csv.ts`, `lib/server/exports.ts` | `iva_desglose` | T8 |
| `lib/ai/providers/local.ts`, `simulated.ts`, `tests/eval/` | Sin desglose inventado; casos mixtos | T9 |
| `app/(app)/panel/[id]/revision/[docId]/*`, `actions.ts` | Formulario y acción | T11, T12 |
| `messages/{es,de,en}.json` | Textos nuevos | T13 |

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Esquema v1/v2, reglas y casos límite, correcciones, servicio de revisión con dobles, CSV, proveedor y eval |
| RLS | `review_document` con base v1: aceptar, auditar solo `{"fields":["lines"]}`, no miembro, versión antigua |
| E2E (Playwright) | Factura mixta, edición con teclado, conflicto, CSV, accesibilidad; doble de Supabase alineado antes |
| Aceptación | En el PC de Vidal: una factura mixta de datos inventados, de la subida al CSV |

## Orden y dependencias
T2 → T3 → T4; T5 depende de T2 y T3; T6 de T4 y T5; T7 de T6; T8 de T3; T9 de T2; T10 de T4. Fase 2: T11 de T6; T12 de T11; T13 en paralelo con T11; T14 de T12 y T13; T15 de todo; T16 y T17 al final.

## Reglas del proceso
- TDD en cada tarea: el test que falla se commitea antes que el código.
- Quien implementa no revisa: cada tarea indica su revisor independiente. `security` no aprueba sus propios cambios.
- Sin cambios en `supabase/migrations/` (comprobación al cierre de cada fase).
- Sin IA ni servicios externos; datos de prueba inventados (ADR-0014).

## Despliegue
Ninguno. Vidal decide cuándo y si publica.

---
© 2026 VIDAL ECOSYSTEM.
