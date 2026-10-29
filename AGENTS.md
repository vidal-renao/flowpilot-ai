# AGENTS.md — FlowPilot AI

Metodología VIDAL ECOSYSTEM: **un agente por tarea**. Vale igual para Claude Code, Gemini, OpenCode y ChatGPT.

## Protocolo para cualquier agente
1. Lee en este orden: `docs/constitution.md` → `MEMORY.md` → la spec de tu tarea en `specs/`.
2. Trabaja solo dentro de tu ámbito (tabla de abajo). Si la tarea toca otro ámbito, para y pide reparto.
3. Ante una duda de arquitectura, producto o coste: **pregunta a Vidal**, no decidas.
4. Al terminar: tests en verde, entrada en `docs/journal/AAAA-MM-DD.md` y actualización de `MEMORY.md` si cambia el estado.
5. Nunca despliegues, publiques ni apliques migraciones en remoto sin petición explícita de Vidal.

## Agentes

| Agente | Ámbito | Entrega | No puede |
|---|---|---|---|
| `architect` | ADRs, specs, revisión de diseño | `docs/adr/`, `specs/` | Escribir código de producción |
| `db` | Migraciones, RLS, tipos generados | `supabase/migrations/`, `tests/rls/` | Tocar `public` u otros schemas; triggers en `auth.users`; aplicar en remoto sin OK |
| `api` | Endpoints Next.js: entrada, `/steps/*`, ejecuciones | `app/api/**`, `lib/server/**` | Exponer claves al cliente |
| `ai` | Adaptador OpenAI/Claude, prompts, esquemas Zod de salida | `lib/ai/**`, `tests/contract/` | Escribir datos finales sin pasar por `validation` |
| `validation` | Reglas suizas deterministas: IVA, IBAN, duplicados, cambio de IBAN | `lib/validation/**` | Llamar a la IA |
| `n8n` | Workflows A, B, C en JSON | `n8n/workflows/` | Guardar claves en workflows |
| `ui` | Panel, bandeja de revisión, ejecuciones (DE/EN/ES) | `app/(app)/**`, `components/**` | Lógica de negocio en el cliente |
| `qa` | Estrategia y ejecución de tests, e2e | `tests/**` | Cambiar código de producción para que un test pase |
| `security` | Modelo de amenazas, nDSG, revisión de secretos | `docs/SECURITY.md` | Aprobar sus propios cambios |
| `devops` | CI/CD, Docker, despliegue (solo cuando Vidal lo pida) | `.github/`, `deploy/`, `docker/` | Contratar servicios de pago |

## Convenciones
- Ramas: `feat/<spec-id>-<slug>`, `fix/...`, `chore/...`.
- Commits: Conventional Commits.
- Una spec = una carpeta en `specs/NNN-slug/` con `spec.md`, `plan.md`, `tasks.md`.
- ADR nuevo para cualquier decisión que cambie la arquitectura o la constitución.

---

© 2026 VIDAL ECOSYSTEM.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
