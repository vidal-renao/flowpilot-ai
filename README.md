# FlowPilot AI

SaaS multi-cliente para PYMEs de Suiza y Liechtenstein: automatiza la entrada de **documentos** (facturas, presupuestos, pedidos) y **leads** con n8n, webhooks e IA, con validación suiza, revisión humana y monitorización de ejecuciones.

- Diseño vivo (fuente de verdad): https://claude.ai/artifact/8QfYbDZkDwDUtfUkBCU9Mm
- Reglas no negociables: [`docs/constitution.md`](docs/constitution.md)
- Decisiones: [`docs/adr/`](docs/adr/)
- Agentes y reparto de tareas: [`AGENTS.md`](AGENTS.md)
- Estado y contexto para agentes: [`MEMORY.md`](MEMORY.md)

## Stack

| Pieza | Tecnología |
|---|---|
| App, API, webhooks | Next.js (TypeScript estricto) en Vercel |
| Datos, Auth, Storage, cola | Supabase `upuhppsbolpdpaighzfq` (eu-central-2, Zúrich), schema `flowpilot` |
| Orquestación | n8n: docker compose en dev; k3s en VPS en fase 2 (ADR-0006) |
| IA | Adaptador OpenAI (por defecto) + Claude |
| Primer destino | Export CSV |

## Estructura

```
AGENTS.md            agentes, responsabilidades y límites
MEMORY.md            estado del proyecto para cualquier agente
docs/
  constitution.md    reglas no negociables
  adr/               decisiones de arquitectura (ADR-NNNN)
  journal/           diario de trabajo por fecha
specs/               especificaciones por funcionalidad (SDD)
tests/               tests de RLS, contrato de IA, validación
supabase/migrations/ migraciones SQL (única vía de cambio de schema)
n8n/workflows/       workflows n8n exportados en JSON
docker/              Dockerfiles y docker compose de desarrollo
deploy/              Helm y manifiestos de k3s (fase 2)
```

## Arranque local

Ver [`docker/README.md`](docker/README.md): `docker compose -f docker/compose.dev.yml up -d` y `npm run dev`.

## Estado

Fase 1 · Núcleo — esqueleto y entorno de desarrollo. Ver `MEMORY.md`.

---

© 2026 VIDAL ECOSYSTEM. Todos los derechos reservados.
