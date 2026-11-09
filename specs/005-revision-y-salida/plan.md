# Plan · Spec 005 · B5 · Revisión y salida

Estado: **Aprobado por Vidal el 2026-11-09**, con D1–D7 (ADR-0011). Sin implementar. Agente: `architect`.

## Pantallas
| Ruta | Contenido | Roles |
|---|---|---|
| `/panel/[id]/revision` | Bandeja: lista de documentos en revisión con resumen de reglas | Miembros |
| `/panel/[id]/revision/[docId]` | PDF a la izquierda, campos y reglas a la derecha; corregir, aprobar, rechazar | Propietario, editor, revisor |
| `/panel/[id]/ejecuciones` | Ejecuciones con pasos y «Reintentar» | Miembros; reintentar solo propietario |
| `/api/exports/[id]/csv` | Descarga del CSV | Propietario y editor |
| `/api/documents/[id]/pdf?inline=1` | PDF servido por la app para el visor (ADR-0011 §9) | Miembros |

## Base de datos (migración 0010, `review_export`)
- `documents`: `reviewed jsonb`, `reviewed_by`, `reviewed_at`, `review_version integer` (control de concurrencia), `exported_at`.
- `review_document(p_document, p_version, p_reviewed, p_validation, p_confirmed, p_reason)`: guarda correcciones y reglas recalculadas; aprueba si no quedan `fail` sin confirmar. Rol comprobado con `has_role`.
- `reject_document(p_document, p_version, p_reason)`: motivo de una lista fija.
- `retry_execution(p_execution)`: solo propietario y solo desde `fallido`.
- `mark_exported(p_workspace, p_documents uuid[])`: marca y audita.
- `audit_log.target_type` admite `export`.

Las funciones son `security definer` para `authenticated` y comprueban rol dentro: así la escritura nunca depende del cliente.

## Código
| Archivo | Contenido |
|---|---|
| `lib/review/` | Recalcular reglas con los datos revisados; mensajes claros por regla |
| `lib/export/csv.ts` | Generación del CSV con neutralización de fórmulas |
| `app/(app)/panel/[id]/revision/**` | Bandeja y detalle |
| `app/(app)/panel/[id]/ejecuciones/page.tsx` | Panel de ejecuciones |

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | CSV (BOM, separador, fórmulas), mensajes de reglas, recálculo tras corregir |
| RLS | Cada función por rol, concurrencia, otro espacio |
| E2E (Playwright) | Revisar, corregir, aprobar y exportar contra Postgres de tests y un doble de Storage |
| Aceptación | En el PC de Vidal: aprobar una factura, rechazar el duplicado, reintentar una fallida y abrir el CSV en Excel |

## Migración y despliegue
La 0010 se aplica en Zúrich solo con OK expreso. Sin despliegue y sin gasto.

---
© 2026 VIDAL ECOSYSTEM.
