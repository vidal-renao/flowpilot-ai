# ADR-0006 · Alcance de Kubernetes y entorno de desarrollo

- **Estado:** Aceptado
- **Fecha:** 2026-10-29
- **Decide:** Vidal Reñao Lopelo

## Contexto
DevOps forma parte del proyecto (Docker, k3s, Helm, CI/CD, observabilidad). Había que fijar qué corre en el clúster y cómo se trabaja en local con paridad respecto a producción.

## Decisión
1. **k3s solo aloja el plano de automatización:** n8n, worker de la cola, CronJob de reintentos, Traefik + cert-manager, Prometheus, Grafana y Loki. La app Next.js sigue en **Vercel**; su Dockerfile se construye y se escanea en el pipeline para poder portarla.
2. **Desarrollo con `docker compose`:** imagen oficial `n8nio/n8n` (la misma que en k3s) + túnel Cloudflare.
3. **Base interna de n8n en `dev`:** contenedor Postgres en el mismo compose. El schema `n8n` en Supabase (ADR-0002) se usa solo en `staging` y `prod`.
4. Workflows versionados en `n8n/workflows/` (JSON), independientes de la base del motor.

## Consecuencias
- (+) Clúster real con varios workloads, sin duplicar lo que Vercel ya resuelve; cabe en un VPS de 4 GB.
- (+) Paridad de imagen y de motor de base de datos entre dev y producción.
- (+) El Supabase compartido no se toca hasta staging.
- (−) Requiere Docker Desktop (WSL2) en el PC de desarrollo; disponible.
- (−) Meter la app en k3s más adelante exige un chart nuevo en `deploy/` (sin cambio de arquitectura).

## Alternativas descartadas
- App Next.js también en k3s: más RAM (VPS más caro) y operación propia de la app.
- `npx n8n`: entorno distinto de producción.
- SQLite en dev: motor distinto de producción.
- Schema `n8n` en Supabase desde dev: el PC escribiría en un proyecto compartido con apps de clientes.

---
© 2026 VIDAL ECOSYSTEM.
