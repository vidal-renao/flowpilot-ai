# Entorno de desarrollo · FlowPilot AI

n8n 2.46.2 + Postgres 17 en local, y túnel Cloudflare opcional (ADR-0006). Requiere Docker Desktop.

## Primera vez
```powershell
cd "C:\Users\Vidal\VIDAL ECOSYSTEM\flowpilot-ai"
Copy-Item docker\.env.example docker\.env
# Rellena N8N_DB_PASSWORD y N8N_ENCRYPTION_KEY en docker\.env
docker compose -f docker/compose.dev.yml up -d
```
Abre http://localhost:5678 y crea la cuenta de propietario local.

> Guarda `N8N_ENCRYPTION_KEY`: si cambia, n8n no puede descifrar las credenciales ya guardadas.

## Día a día
| Acción | Comando |
|---|---|
| Arrancar | `docker compose -f docker/compose.dev.yml up -d` |
| Ver logs | `docker compose -f docker/compose.dev.yml logs -f n8n` |
| Parar | `docker compose -f docker/compose.dev.yml down` |
| Borrar todo (base incluida) | `docker compose -f docker/compose.dev.yml down -v` |
| Túnel público para webhooks | `docker compose -f docker/compose.dev.yml --profile tunnel up -d` y la URL sale en `logs tunnel` |

## Worker
`docker compose up` también construye y arranca el worker (ADR-0008). Necesita `FLOWPILOT_WORKER_TOKEN` y `N8N_TRIGGER_TOKEN` en `docker/.env`; el primero debe coincidir con el de `.env.local`. No recibe credenciales de base de datos ni claves de IA.

## Workflows
Los JSON de `n8n/workflows/` se montan en `/home/node/workflows` (solo lectura). Con el compose arrancado:
```powershell
npm run n8n:bootstrap
```
Crea las credenciales desde `docker/.env`, importa y publica los workflows, y reinicia n8n. Vuelve a ejecutarlo tras cambiar un workflow o rotar un token. Si n8n se reinicia con otra `N8N_ENCRYPTION_KEY`, también.

## App Next.js
```powershell
npm install
npm run dev     # http://localhost:3100 · salud: /api/health
```
Desde n8n, la API se llama en `http://host.docker.internal:3100` (puerto fijo de FlowPilot).

---
© 2026 VIDAL ECOSYSTEM.
