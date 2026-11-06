# Runbook · Rotar tokens de servicio

Para cada token de ADR-0008. Úsalo cada 90 días, si un token se expone o cuando sale alguien con acceso. Desarrollo local; producción usará Sealed Secrets y Vercel (constitución §6.4).

Genera cada token nuevo así, sin pegarlo en ningún chat:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Dónde vive cada token

| Token | Lo usa | `.env.local` | `docker/.env` |
|---|---|---|---|
| `FLOWPILOT_SERVICE_TOKEN` | n8n → API | Sí | Sí, mismo valor |
| `FLOWPILOT_WORKER_TOKEN` | Worker → API | Sí | Sí, mismo valor |
| `N8N_TRIGGER_TOKEN` | Worker → n8n | No | Sí |

Los tres deben ser distintos y tener al menos 32 caracteres. `npm run n8n:bootstrap` lo comprueba antes de tocar n8n.

## `FLOWPILOT_SERVICE_TOKEN` o `FLOWPILOT_WORKER_TOKEN`, sin parada

1. En `.env.local`, copia el valor actual a `<TOKEN>_PREVIOUS` y pon el nuevo en `<TOKEN>`.
2. Reinicia la app. Ahora valen los dos.
3. Pon el nuevo en `docker/.env`.
4. Servicio: `npm run n8n:bootstrap`. Worker: `docker compose -f docker/compose.dev.yml up -d worker`.
5. Comprueba que un documento llega a `revision` o que el worker no registra `401`.
6. Borra `<TOKEN>_PREVIOUS` de `.env.local` y reinicia la app. El anterior deja de valer.

## `N8N_TRIGGER_TOKEN`, con parada breve

1. Pon el nuevo en `docker/.env`.
2. `npm run n8n:bootstrap` y `docker compose -f docker/compose.dev.yml up -d worker`.

Mientras tanto n8n responde `403` y el worker libera los trabajos sin gastar intentos.

## Si el token se expuso
1. Rótalo sin esperar, saltando el paso del token anterior: el expuesto no debe seguir valiendo.
2. Anota en `docs/journal/` qué token, cuándo y dónde se expuso, sin el valor.
3. `FLOWPILOT_SECRETS_KEY` y `SUPABASE_SERVICE_ROLE_KEY` tienen su propio procedimiento (pendiente).

## Señales de un token incoherente
- Worker con `status: 403` o `404` repetidos: `N8N_TRIGGER_TOKEN` o workflows sin publicar.
- Ejecuciones de n8n con `401` y ningún paso en Supabase: `FLOWPILOT_SERVICE_TOKEN` (incidente de T9).
- Worker con «reclamo fallido» y `status: 401`: `FLOWPILOT_WORKER_TOKEN`.

---
© 2026 VIDAL ECOSYSTEM.
