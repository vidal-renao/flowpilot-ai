# Plan · Spec 012 · Entrada de facturas por email (IMAP en n8n)

Estado: **Borrador, pendiente de aprobación de Vidal** (spec y D1–D9). Sin implementar. Agente: `architect`.

El plan tiene **dos fases con una puerta**. La fase 1 averigua qué puede hacer n8n 2.46.2 y qué cuesta el buzón de test; con sus resultados, Vidal decide D1 (y confirma D7). La fase 2 solo empieza tras esa decisión. Total: 10 tareas (3 + 7), el máximo permitido.

> **Alcance del plan:** vale para D1 = (a) o D1 = (d) **solo si** el firmador (d) cabe en las tareas de la fase 2 con ajustes menores. Si Vidal elige (b) o (d) con cambios mayores (endpoint nuevo, migración, contenedor nuevo con su imagen), el plan se **reabre** y se escribe un plan 012-bis: no se amplían las 10 tareas.

## Piezas
| Pieza | Contenido | Dónde |
|---|---|---|
| Workflow D | IMAP → filtrar → estado por adjunto → firmar → `POST /api/webhooks/[sourceId]`; inactivo por defecto; ajustes de retención por workflow | `n8n/workflows/email-d.json` |
| Módulo puro de filtrado y estado | Parseo de `From`, allowlist, `Authentication-Results`, tamaño, dedupe por SHA-256, tope de ciclos y cuarentena | `n8n/lib/` (ubicación a confirmar en T1) |
| Firmador | Según D1: (a) dentro de n8n, (d) contenedor mínimo, (b) endpoint propio (plan nuevo) | Por decidir |
| Buzón de test | Servicio GreenMail con perfil `mail-test`, solo dev | `docker/compose.dev.yml` |
| Bootstrap | Variables de email opcionales, credenciales de D, D publicado inactivo | `scripts/n8n-bootstrap.mts` |
| Pruebas | Estructura de JSON, módulo puro, bootstrap, compose en CI, e2e con doble de la app | `tests/unit/`, script `test:email-e2e` |
| Documentación | ADR de D1, runbook de alta de buzón, amenazas, evidencias | `docs/adr/`, `docs/runbooks/`, `docs/SECURITY.md`, `docs/qa/` |

## Flujo previsto
```mermaid
flowchart LR
  B[Buzón IMAP dedicado] --> D[Workflow D en n8n]
  D -->|filtra remitente, autenticidad, tipo, tamaño| D
  D -->|PDF + firma HMAC| W["POST /api/webhooks/[sourceId]"]
  W --> I[ingest_document: Storage + documento + job]
  I --> A[Workflow A: extract, validate]
  A --> R[Bandeja de revisión]
  D -.->|cuarentena o fallo| C[Workflow C → /api/engine-errors]
```

## Fases
| Fase | Tareas | Puerta de salida |
|---|---|---|
| 1 · Estudio | T1, T2, T3 | Informe de T3 con resultados Verified/Unknown; **Vidal decide D1** y confirma D7 |
| 2 · Implementación | T4 a T10 | Criterios de aceptación de REQ-012-01 a 24 con evidencia en `docs/qa/` |

## Base de datos
Ninguna migración con D6-a (recomendado). Si Vidal elige D6-b o D1-b: tarea nueva de `db` con tests RLS primero, y se reabre el plan.

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Módulo puro (From, allowlist, autenticidad, tamaño, dedupe, ciclos); bootstrap con variables opcionales |
| Estructura | JSON de D: sin secretos, credenciales por referencia, ajustes de retención, códigos de lista cerrada, URL correcta; A y C intactos |
| Compose | `docker compose config` en CI, dev (con y sin `--profile mail-test`) y remoto |
| e2e local | GreenMail + n8n + doble de la app con `verifySignature` real (REQ-012-23) |
| Aceptación | Con el buzón real, solo cuando Vidal lo aporte y lo pida (Pending) |

## Migración y despliegue
Sin migración. Sin despliegue, sin activar D en remoto y sin gasto.

---
© 2026 VIDAL ECOSYSTEM.
