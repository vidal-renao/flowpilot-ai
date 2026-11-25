# Runbook · Plano de automatización en remoto

Spec 008. Lleva n8n, su Postgres y el worker a un servidor con Docker. La app sigue en Vercel y los datos en Supabase (ADR-0001).

> Contratar el servidor y desplegar requiere el OK de Vidal (constitución §2 y §3).

## 0. Requisitos del servidor

- Linux con 2 GB de RAM o más (Ubuntu 24.04 LTS recomendado), arquitectura x86_64 o arm64.
- Docker Engine con el plugin Compose.
- Acceso SSH solo con clave; contraseña desactivada.
- Salida HTTPS a internet. **No hace falta abrir ningún puerto de entrada** salvo SSH.

## 1. Preparar el servidor (una vez)

```sh
sudo apt update && sudo apt -y upgrade
curl -fsSL https://get.docker.com | sh          # Docker Engine + Compose (script oficial)
sudo usermod -aG docker "$USER" && newgrp docker
sudo ufw allow OpenSSH && sudo ufw enable        # solo SSH de entrada
git clone https://github.com/vidal-renao/flowpilot-ai.git && cd flowpilot-ai
```

El repo es privado: usa una deploy key de solo lectura o un token de GitHub con alcance mínimo.

## 2. Secretos

```sh
cp docker/.env.example docker/.env && chmod 600 docker/.env
```

Rellena `docker/.env`:

| Variable | Valor |
|---|---|
| `N8N_DB_PASSWORD`, `N8N_ENCRYPTION_KEY` | Nuevos, `openssl rand -hex 32`. Guarda la clave de cifrado fuera del servidor |
| `FLOWPILOT_WORKER_TOKEN`, `FLOWPILOT_SERVICE_TOKEN` | Los mismos que en Vercel Production |
| `N8N_TRIGGER_TOKEN` | Nuevo (solo lo usan worker y n8n) |
| `API_BASE_URL` | `https://flowpilot-ai-vidal-renaos-projects.vercel.app` |

Nunca se commitea `docker/.env`.

## 3. Arrancar

```sh
docker compose -f docker/compose.remote.yml up -d --build
docker compose -f docker/compose.remote.yml ps          # postgres y n8n "healthy", worker "running"
```

Importar credenciales y publicar los workflows (necesita Node 22 en el servidor, o ejecútalo desde tu PC con el contexto de Docker del servidor):

```sh
npm ci
FLOWPILOT_COMPOSE_FILE=docker/compose.remote.yml npm run n8n:bootstrap -- --sin-app
```

**Antes de arrancar el remoto, para el worker del PC** (`docker compose -f docker/compose.dev.yml stop worker`): dos workers no duplican trabajos, pero duplican el sondeo (Spec 007).

## 4. Panel de n8n

Sin puerto público. Desde tu PC:

```sh
ssh -L 5678:127.0.0.1:5678 usuario@servidor
```

y abre http://localhost:5678.

## 5. Comprobar

- `docker compose -f docker/compose.remote.yml logs --tail 50 worker`: sin `401`.
- Sube una factura de prueba en la app y mira **Ejecuciones**: debe pasar a revisión en menos de un minuto.

## 6. Copias de seguridad

```sh
crontab -e
# 03:15 cada día
15 3 * * * cd $HOME/flowpilot-ai && ./docker/backup-n8n.sh >> backups/backup.log 2>&1
```

Restaurar (prueba obligatoria antes de dar el entorno por bueno, REQ-008-05):

```sh
gzip -cd backups/n8n-AAAAMMDD-HHMM.sql.gz | docker compose -f docker/compose.remote.yml exec -T postgres psql -U n8n -d n8n
```

Las credenciales de n8n solo se descifran con la misma `N8N_ENCRYPTION_KEY`.

## 7. Actualizar

```sh
git pull && docker compose -f docker/compose.remote.yml up -d --build
```

Si cambia un workflow o se rota un token, repite el bootstrap del paso 3.

## 8. Volver atrás

```sh
docker compose -f docker/compose.remote.yml down        # sin -v: conserva los datos
```

y arranca de nuevo el compose de desarrollo en el PC. Los trabajos esperan en la cola de Supabase mientras tanto.

---
© 2026 VIDAL ECOSYSTEM.
