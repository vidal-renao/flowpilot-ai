# ADR-0005 · Retención de datos

- **Estado:** Aceptado
- **Decide:** Vidal Reñao Lopelo
- **Fecha:** 2026-10-29

## Contexto
nDSG exige minimización y plazos de conservación definidos. Además el proyecto Supabase es compartido y con cuota limitada (ADR-0002).

## Decisión
| Dato | Plazo | Acción |
|---|---|---|
| PDF en Storage | 90 días tras `completado` o `rechazado` | Borrado físico |
| Campos extraídos (`documents.extracted`) | 90 días tras `completado` | Se vacían; quedan metadatos |
| Leads | 90 días tras cerrar | Anonimización |
| `executions`, `execution_steps`, `ai_calls` | 12 meses | Borrado (sin datos personales) |
| `audit_log` | 12 meses mínimo | Solo inserción; purga por job con rol dedicado |

- Plazo configurable por espacio (30–365 días), por defecto 90.
- Job diario de purga en la app (no en n8n), con entrada en `audit_log` por lote.
- Nota: obligaciones contables suizas (conservación de 10 años) recaen en el cliente; FlowPilot no es su archivo contable, y así se dirá en los términos.

## Aprobación
- 2026-10-29: Vidal aprueba 90 días por defecto para documentos y leads, y 12 meses para auditoría y ejecuciones.

---
© 2026 VIDAL ECOSYSTEM.
