# Plan · Spec 012 · Entrada de facturas por email (IMAP en n8n)

Estado: **Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal** (spec y D1–D9). Sin implementar. Agente: `architect`.

El plan tiene **dos fases con una puerta**. La fase 1 deja listo el buzón de test (T1) y averigua qué puede hacer n8n 2.46.2 contra él (T2); con el informe de T3, Vidal decide D1 y D7. La fase 2 solo empieza tras esa decisión. Total: 10 tareas (3 + 7), el máximo permitido.

> **Alcance del plan:** vale **solo para D1 = (a)**. Elegir (d) (firmador en contenedor aparte) o (b) (endpoint propio con migración) **reabre el plan como 012-bis**: hacen falta tareas propias para construir el firmador, probarlo y ponerlo en `compose.remote.yml`, o para la migración y los tests RLS, y no caben en las 10 de este plan. Los requisitos REQ-012-12 y -22 son neutrales respecto a D1; las tareas T4 a T7 se reescriben en 012-bis según la opción elegida.

## Piezas
| Pieza | Contenido | Dónde |
|---|---|---|
| Workflow D | IMAP → filtrar → estado por adjunto → firmar → `POST /api/webhooks/[sourceId]`; inactivo por defecto; ajustes de retención por workflow | `n8n/workflows/email-d.json` |
| Módulo puro de filtrado y estado | Parseo de `From`, allowlist, `Authentication-Results`, tamaño, dedupe dentro del correo, identidad en tres niveles y clave con tamaño, clasificación de fallos, plazo de 24 h con pausas, cerrojo con latido y cuarentena; el código embebido en el JSON se genera desde él | `n8n/lib/` (ubicación a confirmar en T2) |
| Firmador | Según D1: (a) dentro de n8n (este plan); (d) contenedor mínimo o (b) endpoint propio (plan 012-bis) | Por decidir |
| Buzón de test | Servicio GreenMail con perfil `mail-test`, solo dev | `docker/compose.dev.yml` |
| Bootstrap y entorno | Variables de email opcionales, credenciales de D, D publicado inactivo; variables nuevas documentadas | `scripts/n8n-bootstrap.mts`, `docker/.env.example`, `docker/README.md`, README |
| Pruebas | Estructura de JSON, módulo puro, sincronía módulo–JSON, bootstrap, compose en CI, e2e con doble de la app | `tests/unit/`, script `test:email-e2e` en `scripts/` (reparto) |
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

## Reintentos de entrada y ADR-0008
D reintenta y pone en cuarentena **antes** de que exista ejecución o job, lo que no encaja con «la política de reintentos vive en un solo sitio» de ADR-0008. Se anota en «Diferencias detectadas» de la spec y el ADR de T10 lo justifica (reintento de entrada, previo a toda ejecución); no se resuelve aquí.

## Fases
| Fase | Tareas | Puerta de salida |
|---|---|---|
| 1 · Estudio | T1 (buzón de test), T2 (n8n, usa el buzón de T1), T3 | Informe de T3 con resultados Verified/Unknown; **Vidal decide D1 y D7** |
| 2 · Implementación | T4 a T10 | Criterios de aceptación de REQ-012-01 a 26 con evidencia en `docs/qa/` |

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
