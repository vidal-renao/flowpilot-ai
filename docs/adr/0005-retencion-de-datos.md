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
| `audit_log` | **sin plazo** (ADR-0013) | Solo inserción; nunca se purga — solo guarda ids, acciones y nombres de campo, nunca valores |
| Metadatos del documento (nombre, tamaño, SHA-256, quién lo subió) | **mientras exista el espacio** (ADR-0013) | No se purgan con los campos extraídos; el SHA-256 es lo que detecta reenvíos después de la purga |
| Último IBAN por proveedor (`flowpilot.supplier_last_iban`, M-2) | **mientras exista el espacio** | Solo CHE/nombre del proveedor (clave normalizada, nunca en claro), IBAN y fecha — nunca importes ni el documento. Se actualiza solo al **aprobar** un documento (nunca con un borrador sin revisar). Sobrevive a la purga de 90 días para que la alarma antifraude `iban_changed` siga viendo el cambio de banco de un proveedor poco frecuente; sin esta tabla, un proveedor al que se le factura menos de una vez cada 90 días nunca disparaba la alarma |

- Plazo configurable por espacio (30–365 días), por defecto 90.
- Job diario de purga en la app (no en n8n), con entrada en `audit_log` por lote.
- Nota: obligaciones contables suizas (conservación de 10 años) recaen en el cliente; FlowPilot no es su archivo contable, y así se dirá en los términos.

## Aprobación
- 2026-10-29: Vidal aprueba 90 días por defecto para documentos y leads, y 12 meses para auditoría y ejecuciones.
- 2026-11-20: Vidal aprueba ADR-0013 — `audit_log` sin plazo y metadatos del documento mientras exista el espacio, en lugar de los 12 meses de este ADR (que los triggers de solo-inserción nunca permitieron cumplir).
- 2026-11-20: Vidal elige, vía `AskUserQuestion` (hallazgo M-2 de `docs/qa/2026-11-12-auditoria-mvp.md`), guardar el último IBAN por proveedor en una tabla aparte que sobreviva a la purga, en vez de aceptar que la alarma antifraude solo cubra la ventana de retención.

---
© 2026 VIDAL ECOSYSTEM.
