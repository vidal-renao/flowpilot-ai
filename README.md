# FlowPilot AI — Automatización de documentos y leads para PYMEs en Suiza y Liechtenstein

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase&logoColor=white)
![n8n](https://img.shields.io/badge/n8n-workflows-EA4B71?logo=n8n&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-dev-2496ED?logo=docker&logoColor=white)

> Multi-tenant SaaS that turns invoices, quotes, orders and leads into structured data with n8n, webhooks and AI, with Swiss validation and a human review step before anything is saved.

**Resumen (ES):** SaaS multi-cliente para PYMEs de Suiza y Liechtenstein. Automatiza la entrada de facturas, presupuestos, pedidos y leads con n8n, webhooks e IA, con validación suiza, revisión humana y monitorización de ejecuciones. Primer destino: exportación CSV.

## El problema

Muchas PYMEs siguen introduciendo a mano los datos de facturas, presupuestos y leads, en varios sistemas y con errores de transcripción.

## La solución

- **Entrada automatizada:** webhooks y flujos n8n reciben documentos y leads y los llevan a una cola en Supabase.
- **Extracción con IA:** adaptador de proveedor (OpenAI por defecto, Claude también disponible).
- **Revisión humana:** los datos extraídos pasan por revisión antes de considerarse válidos.
- **Monitorización de ejecuciones:** seguimiento de los flujos y de su estado.
- **Primer destino:** exportación CSV.

## Stack

| Pieza | Tecnología |
|---|---|
| App, API y webhooks | Next.js (TypeScript estricto), desplegado en Vercel |
| Datos, autenticación, almacenamiento y cola | Supabase (región UE), esquema dedicado `flowpilot` |
| Orquestación | n8n; Docker Compose en desarrollo; k3s previsto en fase 2 (ADR-0006) |
| IA | Adaptador OpenAI (por defecto) y Claude |

## Estructura del repositorio

```
AGENTS.md            agentes, responsabilidades y límites
MEMORY.md            estado del proyecto
docs/                constitución, decisiones de arquitectura (ADR) y diario de trabajo
specs/               especificaciones por funcionalidad (SDD)
tests/               pruebas de RLS, contrato de IA y validación
supabase/migrations/ migraciones SQL (única vía para cambiar el esquema)
n8n/workflows/       flujos n8n exportados en JSON
docker/              Dockerfiles y Docker Compose de desarrollo
deploy/              Helm y manifiestos k3s (fase 2)
```

## Arranque local

```bash
docker compose -f docker/compose.dev.yml up -d
npm run dev
```

Ver [`docker/README.md`](docker/README.md). Copia `.env.example` a `.env.local` y rellena tus propios valores.

## Seguridad y privacidad

- **Secretos:** los secretos de webhooks y entradas se gestionan con un procedimiento documentado de rotación (ADR-0007 y runbook de rotación en `docs/`).
- **Aislamiento:** pruebas de RLS en `tests/`; la base de datos se gestiona solo con migraciones versionadas.
- **Datos de clientes:** las facturas y documentos son datos personales y comerciales. No incluyas documentos reales en el repositorio ni en los datos de prueba.
- **Cumplimiento:** el diseño tiene en cuenta el marco de protección de datos suizo. `[PENDIENTE DE CONFIRMAR: no se ha hecho una evaluación formal de cumplimiento]`

## Estado

Fase 1 · Núcleo: esqueleto y entorno de desarrollo. Ver `MEMORY.md` para el estado actual. `[PENDIENTE DE CONFIRMAR: funcionalidades en producción]`

## Autor

Desarrollado por **Vidal Reñao Lopelo** · [Portfolio](https://vidal-pro-portfolio.vercel.app/en) · [LinkedIn](https://www.linkedin.com/in/vidalrenao/)

## Licencia

© VIDAL ECOSYSTEM. Todos los derechos reservados.
