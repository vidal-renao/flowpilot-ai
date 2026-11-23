# QA · Diagnóstico completo del estado de FlowPilot AI

- **Resultado:** repo, CI, despliegue en Vercel y base de datos en orden. Un hallazgo abierto (local, n8n↔Postgres) sin relación con los cambios de este mismo día; una duda a confirmar por Vidal en Supabase (`flowpilot.supplier_last_iban`).
- **Fecha:** 2026-11-23 · **Agente:** el mismo que cerró el pendiente de las recargas (#64–#66) en el día.
- **Revisor:** el mismo asistente. **No es una revisión independiente** (`AGENTS.md`).
- Pedido por Vidal tras confirmar en su PC que el bucle de recargas de `npm run dev` quedó cerrado: *"haz un diagnostico de todo, ademas debemos documentarlo"*.
- Ningún secreto real aparece en este documento.

## 1. GitHub

| Comprobación | Resultado |
|---|---|
| `main` | `324aa2c` (coincide con la última entrega de hoy, #66) |
| PRs abiertas | 0 |
| Issues abiertas | 0 (el campo `open_issues_count` del repo mostraba 1 en una lectura anterior; la consulta directa al endpoint de issues confirma 0 — contador probablemente obsoleto en caché de GitHub, sin efecto práctico) |
| CI en los últimos 3 commits de `main` (#64, #65, #66) | `completed` / `success` en los tres |

**Verified.**

## 2. Vercel

| Comprobación | Resultado |
|---|---|
| Despliegue de producción | `READY`, commit `324aa2c`, región `fra1` |
| Alias de producción | `flowpilot-ai-teal-seven.vercel.app` y los demás alias habituales, todos apuntando al mismo despliegue |
| Variables de entorno | **Unknown** — el token MCP usado no tiene permiso de lectura sobre `GET /v10/projects/{id}/env` (403 "forbidden"), no es un fallo del proyecto |
| Errores de runtime (24h) | **Unknown** — mismo tipo de 403 en el endpoint de `runtime-errors` |

El auto-deploy de Vercel sobre `main` funcionó sin intervención manual para los tres commits de hoy; el pedido de Vidal de "despliega esa mejora" ya estaba satisfecho antes de pedirlo. Variables de entorno y logs de runtime quedan **pendientes de revisar desde el dashboard** o con un token de mayor alcance, si Vidal lo quiere.

**Verified** el estado del despliegue; **Unknown** variables y logs de runtime por límite de permisos del token, no por un problema del proyecto.

## 3. Supabase (`upuhppsbolpdpaighzfq`, Zúrich)

El proyecto es compartido con apps de otros clientes (`aura_core`, `jobpilot`, `staypilot`, `cuadrante`, `reservafacil`, `fieldforce`, `nat_*`, `opspilot`, etc. — ver `00_Contexto_y_reconciliacion.md`). Solo se reporta lo que toca al schema `flowpilot`; el resto de advisories del proyecto no se tocan ni se listan aquí.

| Comprobación | Resultado |
|---|---|
| Migraciones | Última: `20261120180656_supplier_last_iban_fix_field_diff`. Ninguna migración nueva hoy — correcto, los PRs #64-#66 solo tocaron `next.config.ts`, `package.json` y documentación |
| `flowpilot.supplier_last_iban`: RLS activada sin policy | Por defecto deniega todo acceso salvo `service_role` (que salta RLS). Si la tabla solo la usa el backend con la service key, es correcto y no requiere acción. **Pendiente de confirmación de Vidal**: ¿algún cliente necesita leerla vía `authenticated`? |
| Funciones `flowpilot.*` `SECURITY DEFINER` ejecutables por `authenticated` (`accept_invitation`, `accept_invitation_by_id`, `create_invitation`, `create_workspace`, `has_role`, `is_member`, `my_pending_invitations`) | Esperado: gestión de invitaciones y workspaces necesita privilegio elevado controlado. No es un hallazgo nuevo |
| Índices `flowpilot.*` sin uso (`documents_*`, `jobs_*`, `invitations_*`, `workspaces_*`, `execution_steps_*`, `document_embeddings_*`) | Normal: la app aún no tiene tráfico real de producción. No actuar |
| `Leaked Password Protection` desactivada | Decisión ya aplazada por Vidal (pendiente A-3) hasta el primer cliente real. Sin cambios |

**Verified** salvo la línea marcada **Pending** (confirmación de Vidal sobre `supplier_last_iban`).

## 4. Local — Docker / n8n (PC de Vidal, `VIDAL-TRIESEN`)

Diagnosticado en vivo sobre la salida que Vidal pegó en el chat.

| Contenedor | Estado |
|---|---|
| `flowpilot-dev-n8n-1` | `Up 2 hours` |
| `flowpilot-dev-postgres-1` | `Up 2 hours (healthy)` |
| `flowpilot-dev-worker-1` | `Up 2 hours` |

Postgres: logs limpios, checkpoints normales (sin errores, sin reinicios).

n8n: el log de arranque muestra varios episodios de

```
timeout exceeded when trying to connect
Database ping failed (1/3): ...
Database connection recovered
```

que se repiten y se recuperan solos (ningún episodio deja a n8n caído: siempre vuelve a "Database connection recovered"). Postgres, por su lado, no registra ningún error ni reinicio en el mismo intervalo. Es decir: la base está sana, pero la conexión n8n→Postgres sufre cortes intermitentes que n8n absorbe solo.

Ninguno de los cambios de hoy (next.config.ts, next 16.4.6, documentación) tocó `docker/`, `docker-compose.dev.yml` ni nada relacionado con n8n o el worker — el hallazgo es preexistente y no relacionado con el trabajo de esta sesión.

**Hipótesis más probable:** presión de recursos en Docker Desktop/WSL2 en el host (CPU/memoria), no un fallo de configuración — coherente con que Postgres nunca se cae ni reporta error propio, solo que a veces no responde a tiempo al ping de n8n.

**Pending** — abierto, sin impacto conocido en el uso normal (n8n se recupera solo), pero a vigilar si empieza a fallar una ejecución real de workflow. Si Vidal quiere, el siguiente paso sería subir los límites de memoria/CPU de Docker Desktop o revisar el Event Viewer de Windows en las horas de esos cortes.

## 5. Resumen

| Área | Estado |
|---|---|
| GitHub (`main`, PRs, issues, CI) | **Verified** — todo en orden |
| Vercel (producción) | **Verified** — `READY` en el commit correcto |
| Vercel (env vars, runtime logs) | **Unknown** — sin permiso del token MCP, pendiente de mirar desde el dashboard |
| Supabase (migraciones, RLS, funciones, índices `flowpilot`) | **Verified**, salvo `supplier_last_iban` (**Pending** confirmación de Vidal) |
| Docker local (n8n, Postgres, worker) | Contenedores arriba y saludables; **Pending** el corte intermitente n8n↔Postgres, preexistente, sin relación con los cambios de hoy |

---
© 2026 VIDAL ECOSYSTEM.
