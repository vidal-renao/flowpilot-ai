# Plan · Spec 002 · B2 · Orquestación n8n

Estado: **Aprobado por Vidal el 2026-11-06**, con las decisiones D1–D6 de `spec.md`. Sin implementar. Agente: `architect`.

## Flujo
```mermaid
sequenceDiagram
  participant W as Worker
  participant A as API
  participant DB as Supabase
  participant N as n8n
  W->>A: POST /api/jobs/claim
  A->>DB: claim_jobs (skip locked)
  A-->>W: executionId + attempt
  W->>N: POST webhook A
  alt n8n no responde
    W->>A: POST /api/jobs/{id}/release
  else n8n acepta
    N->>A: POST /api/steps/extract
    N->>A: POST /api/steps/validate
    A->>DB: documento en revision
  end
  opt falla un nodo
    N->>A: POST /api/executions/{id}/failed
    A->>DB: reintento o fallido
  end
```

## Base de datos (migración 0007, `job_orchestration`)
- `execution_steps`: añade `attempt smallint not null default 0` y un índice único `(execution_id, attempt, step)`. La tabla está vacía en Zúrich (comprobado el 2026-11-06).
- Funciones `security definer`, con `search_path` vacío, solo para `service_role`:

| Función | Efecto |
|---|---|
| `claim_jobs(p_worker, p_limit, p_lock_seconds)` | Recoge bloqueos caducados y reclama con `for update skip locked` |
| `release_job(p_job, p_attempt)` | Devuelve el intento y programa 60 s |
| `record_step(p_execution, p_attempt, p_step, p_status, p_duration, p_error)` | Registro idempotente; rechaza intentos antiguos |
| `finish_for_review(p_execution, p_attempt, p_duration)` | Registra `validate` y deja `done`, `completado`, `revision` |
| `fail_attempt(p_execution, p_attempt, p_step, p_error)` | Espera 1/5/30 min o `failed`. Códigos: `extract_failed`, `validate_failed`, `report_failed`, `lock_timeout` |

- `audit_log` recibe `execution` como tipo de objetivo y una fila en `execution.failed`. El check de `target_type` se amplía como en 0006.
- La política de reintentos vive en un solo sitio: `fail_attempt`.

## API
| Ruta | Consumidor | Token |
|---|---|---|
| `POST /api/jobs/claim` | Worker | `FLOWPILOT_WORKER_TOKEN` |
| `POST /api/jobs/[id]/release` | Worker | `FLOWPILOT_WORKER_TOKEN` |
| `POST /api/steps/extract` | n8n | `FLOWPILOT_SERVICE_TOKEN` |
| `POST /api/steps/validate` | n8n | `FLOWPILOT_SERVICE_TOKEN` |
| `POST /api/executions/[id]/failed` | n8n | `FLOWPILOT_SERVICE_TOKEN` |
| `POST /api/engine-errors` | n8n, workflow C | `FLOWPILOT_SERVICE_TOKEN` |

- `lib/server/service-auth.ts`: Bearer en tiempo constante, con token actual y anterior.
- `lib/server/orchestration.ts`: llamadas a las funciones y lista de códigos de error.
- `proxy.ts`: excluir `api/jobs`, `api/steps`, `api/executions` y `api/engine-errors` del matcher. No usan sesión de usuario.
- La ruta `/api/webhooks` no se toca en B2.

## Worker
- `worker/index.ts`: bucle de sondeo sin dependencias de Next.js. Solo `fetch` y variables propias validadas con Zod.
- `docker/worker.Dockerfile`: multietapa, usuario `node`, con dependencias propias en `worker/package.json`. Se ejecuta con Node 22 sin paso de compilación.
- `docker/compose.dev.yml`: servicio `worker`, con `API_BASE_URL=http://host.docker.internal:3100` y `N8N_TRIGGER_URL=http://n8n:5678/webhook/...`.
- n8n no gestiona el worker ni comparte sus tokens.

## Workflows
- `n8n/workflows/documents-a.json` y `errors-c.json`, con ids fijos para poder publicarlos por CLI.
- Webhook con Header Auth que responde al recibir; timeout de 300 s en los nodos HTTP; sin reintentos en los nodos.
- Cada nodo HTTP de A usa `onError: continueErrorOutput` hacia «Reportar fallo» (T2). C envía solo ids, nunca `execution.error`.
- Credenciales gestionadas por n8n: `N8N_BLOCK_ENV_ACCESS_IN_NODE` sigue con su valor por defecto en n8n 2.
- `scripts/n8n-bootstrap.mts`: credenciales desde `docker/.env` en un archivo temporal, `import:workflow --separate` y `publish:workflow --id=<id>` para todos, porque importar despublica.

## Variables nuevas
| Variable | Dónde | Notas |
|---|---|---|
| `FLOWPILOT_WORKER_TOKEN` | `.env.local`, `docker/.env` | Mínimo 32 caracteres |
| `N8N_TRIGGER_TOKEN` | `docker/.env` | Worker → n8n |
| `FLOWPILOT_SERVICE_TOKEN_PREVIOUS`, `FLOWPILOT_WORKER_TOKEN_PREVIOUS` | Solo al rotar | Opcionales |
| `JOB_LOCK_TIMEOUT_S` | `.env.local` | 900 por defecto |
| `WORKER_POLL_INTERVAL_S`, `API_BASE_URL`, `N8N_TRIGGER_URL` | `docker/.env` | 10 s en dev |
| `NTFY_URL` | `.env.local` | Opcional (D6) |

`FLOWPILOT_SERVICE_TOKEN` ya existe en `lib/env.ts`; en B2 también pasa a `docker/.env` para crear la credencial de n8n.

## Validación
| Nivel | Qué cubre | Dónde corre |
|---|---|---|
| Unidad | Auth, Zod, códigos de error y bucle del worker con dobles | CI (`npm test`) |
| RLS y SQL | Concurrencia, transiciones, intentos antiguos e idempotencia | CI (`test:rls`) |
| Workflows | JSON sin secretos y con la estructura esperada | CI |
| Imagen | Build y Trivy del worker, sin publicar | CI |
| Aceptación | Documento hasta `revision`; n8n parado; API con 500; fallo definitivo | PC de Vidal, con evidencias en `docs/qa/` |

## Migraciones y despliegue
- La 0007 se aplica en Zúrich solo con OK expreso, igual que la 0006.
- **Vuelta atrás:** la migración documenta su rollback. Mientras no haya datos reales, retirar funciones e índice no pierde información.
- B2 corre en local: sin despliegue, sin pago y sin VPS.

## Pendiente fuera de B2
Se resuelve antes del primer despliegue en Vercel; T11 no lo detecta porque corre en local:
1. **Tamaño:** Vercel limita el cuerpo de una función a 4,5 MB, y hoy aceptamos 10 MB en webhook y subida.
2. **Región:** las funciones corren por defecto en `iad1`. Para PDFs de clientes suizos hay que elegir región antes de desplegar.

---
© 2026 VIDAL ECOSYSTEM.
