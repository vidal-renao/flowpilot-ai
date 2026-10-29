# MEMORY.md — FlowPilot AI

Estado vivo del proyecto. Cualquier agente lo lee al empezar y lo actualiza al terminar si el estado cambia.

## Estado actual (2026-10-29)
- **Fase:** 1 · Núcleo — repo creado con estructura SDD, sin código de aplicación.
- **Puerta 1:** demo de extremo a extremo + vídeo para la propuesta de Upwork.

## Decisiones cerradas
| # | Decisión | ADR |
|---|---|---|
| 1 | Arquitectura híbrida: Vercel guarda y valida, n8n orquesta | ADR-0001 |
| 2 | Schemas `flowpilot` y `n8n` en Supabase `upuhppsbolpdpaighzfq` (Zúrich) | ADR-0002 |
| 3 | IA por defecto OpenAI; Claude como segundo proveedor | ADR-0003 |
| 4 | Primer destino: export CSV; HubSpot en fase 2 | ADR-0004 |
| 5 | Estructura SDD creada a mano | — |

## Abierto
- Retención de datos: propuesta 90 días tras completar (ADR-0005, **Propuesto**).
- n8n en desarrollo: `npx n8n` (handoff) frente a `docker compose` (descripción del proyecto). Pendiente de Vidal.
- Base interna de n8n en fase 1: SQLite local o schema `n8n` en Supabase. Pendiente de Vidal.
- Migración `0001` escrita, **no aplicada** en remoto.

## Siguiente paso
1. Vidal revisa ADRs y migración 0001.
2. Aplicar 0001 (con su OK) y exponer `flowpilot` en la Data API.
3. `specs/001-fase-1-nucleo/` → plan de implementación.
4. Scaffold Next.js (leer `node_modules/next/dist/docs/` por cambios incompatibles).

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
