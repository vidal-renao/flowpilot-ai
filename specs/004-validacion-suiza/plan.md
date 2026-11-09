# Plan · Spec 004 · B4 · Validación suiza

Estado: **Proposed**. Agente: `architect`. Fecha: 2026-11-09. Asume las recomendaciones D1–D6 de `spec.md`.

## Flujo de `validate`
1. Autenticar y validar como hoy.
2. Leer el borrador del documento; si no hay, `skipped`.
3. Buscar en el espacio: documentos con la misma clave de duplicado y el último IBAN del proveedor.
4. Aplicar las reglas puras de `lib/validation/`.
5. `save_validation` + `finish_for_review` en una transacción.

## Código
| Archivo | Contenido |
|---|---|
| `lib/validation/iban.ts` | Mod 97, longitud por país, detección QR |
| `lib/validation/uid.ts` | Dígito de control CHE (tras verificar R1) |
| `lib/validation/amounts.ts` | IVA y total con tolerancia |
| `lib/validation/rules.ts` | Las 11 reglas y `auto_approvable` |
| `lib/validation/schema.ts` | Esquema Zod del resultado |
| `lib/server/validation.ts` | Pasos 2 a 5, con interfaz de datos como en B3 |

## Base de datos (migración 0009, `validation`)
- `documents.validation jsonb`, null hasta validar.
- Índice de expresión para la clave de duplicado dentro del espacio.
- `validation_context(p_execution)`: devuelve, para el mismo espacio y sin el propio documento, si hay duplicado y si cambió el IBAN. Solo `service_role`.
- `save_validation(p_execution, p_attempt, p_validation)`: guarda el resultado y cierra en revisión con la lógica de `finish_for_review`. Solo `service_role`.

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Cada regla con casos válidos, inválidos y límite; IBAN y CHE con ejemplos públicos |
| RLS | `validation_context` no ve otros espacios; funciones solo para `service_role` |
| Rutas | `validate` con borrador válido, inválido y sin borrador |
| Aceptación | En el PC de Vidal: un PDF nuevo sale con todas las reglas en `ok`; subir el mismo PDF otra vez da `duplicate` |

## Migración y despliegue
La 0009 se aplica en Zúrich solo con OK expreso. Sin despliegue y sin gasto.

---
© 2026 VIDAL ECOSYSTEM.
