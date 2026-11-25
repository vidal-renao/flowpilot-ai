#!/bin/sh
# FlowPilot AI · copia diaria de la base de n8n en el servidor (Spec 008, REQ-008-05).
# Uso (cron del servidor, desde la raíz del repo): ./docker/backup-n8n.sh
# Guarda backups/n8n-AAAAMMDD-HHMM.sql.gz y conserva 7 días. No contiene tokens de FlowPilot:
# las credenciales de n8n van cifradas con N8N_ENCRYPTION_KEY, que NO se copia aquí.
# © 2026 VIDAL ECOSYSTEM
set -eu
cd "$(dirname "$0")/.."
DIR="${BACKUP_DIR:-backups}"
mkdir -p "$DIR"
chmod 700 "$DIR"
FILE="$DIR/n8n-$(date +%Y%m%d-%H%M).sql.gz"
docker compose -f docker/compose.remote.yml exec -T postgres pg_dump -U n8n -d n8n --no-owner | gzip > "$FILE"
chmod 600 "$FILE"
# Un volcado vacío indica un fallo silencioso: se borra y se avisa con código de salida.
if [ "$(gzip -cd "$FILE" | head -c 1 | wc -c)" -eq 0 ]; then
  rm -f "$FILE"
  echo "backup-n8n: volcado vacío" >&2
  exit 1
fi
find "$DIR" -name 'n8n-*.sql.gz' -mtime +7 -delete
echo "backup-n8n: $FILE"
