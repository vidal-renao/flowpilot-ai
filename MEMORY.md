# MEMORY.md — FlowPilot AI

Estado vivo del proyecto. Cualquier agente lo lee al empezar y lo actualiza al terminar si el estado cambia.

## Estado actual (2026-10-29)
- **Fase:** 1 · Núcleo — esqueleto Next.js 16.4.3 + entorno dev (docker compose) + CI; sin lógica de negocio todavía.
- **Puerta 1:** demo de extremo a extremo + vídeo para la propuesta de Upwork.

## Decisiones cerradas
| # | Decisión | ADR |
|---|---|---|
| 1 | Arquitectura híbrida: Vercel guarda y valida, n8n orquesta | ADR-0001 |
| 2 | Schemas `flowpilot` y `n8n` en Supabase `upuhppsbolpdpaighzfq` (Zúrich) | ADR-0002 |
| 3 | IA por defecto OpenAI; Claude como segundo proveedor | ADR-0003 |
| 4 | Primer destino: export CSV; HubSpot en fase 2 | ADR-0004 |
| 5 | Estructura SDD creada a mano | — |
| 6 | Retención: 90 días documentos y leads; 12 meses auditoría y ejecuciones | ADR-0005 |
| 7 | k3s solo plano de automatización; app en Vercel | ADR-0006 |
| 8 | Dev con docker compose (`n8nio/n8n`) + Postgres local para n8n | ADR-0006 |

## Abierto
- Migración `0001` escrita, **no aplicada**: se aplicará junto con la primera migración de tablas y RLS (OK de Vidal).
- `vidal-standards/scripts/new-project.mjs` no existe: crearlo a partir de este repo.

## Siguiente paso
1. Vidal arranca el entorno local (`docker/README.md`) y confirma n8n en `localhost:5678` y `/api/health`.
2. Migración 0002: `workspaces`, `memberships`, RLS forzada + `tests/rls/`.
3. `specs/001-fase-1-nucleo/plan.md` y `tasks.md`.

## Versiones fijadas
- Next.js 16.4.3 (Cache Components activado), React 19.3, Zod 4, Vitest; Node ≥ 22.
- n8n `n8nio/n8n:2.46.2`, Postgres `17-alpine`, `cloudflare/cloudflared:2026.10.5`.

## Código reutilizable
- `vidal-renao/invoice-auto`: extracción con Claude Vision, validación IVA, duplicados, pain.001.
- `vidal-renao/jobpilot-ai`: adaptador IA `lib/ai/providers/*`, RLS, avisos ntfy.
- `vidal-renao/ticket-system`: SLA, MCP con Zod.

## Datos fijos
- Supabase: `upuhppsbolpdpaighzfq`, eu-central-2. Otros schemas presentes (no tocar): `aura_core`, `cuadrante`, `jobpilot`, `omnisciencia`, `opspilot`, `staypilot`, `private`, `public`.
- Vercel team: `team_pq3l7uTjuKaC5k0zDjFoS6nz` (Hobby).
- i18n: next-intl DE / EN / ES.

---

© 2026 VIDAL ECOSYSTEM.
