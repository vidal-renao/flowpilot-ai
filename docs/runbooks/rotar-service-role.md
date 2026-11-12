# Runbook · Rotar `SUPABASE_SERVICE_ROLE_KEY`

La clave con la que la app escribe en Supabase **saltando RLS** (`lib/supabase/admin.ts`). Es el secreto más peligroso del proyecto: alcanza **todo** `upuhppsbolpdpaighzfq`, incluidos los schemas de las otras apps (`aura_core`, `cuadrante`, `jobpilot`, `omnisciencia`, `opspilot`, `staypilot`, `public`).

En desarrollo FlowPilot usa una **clave secreta propia** llamada `flowpilot_dev` (`sb_secret_…`), no la clave `service_role` heredada del proyecto. Eso es lo que hace posible rotar sin parada: las claves secretas se crean y se revocan de una en una, y conviven varias a la vez.

Rótala cada 90 días, si se expone, o cuando salga alguien con acceso.

## 0. Si la clave se ha expuesto: primero revocar

No sigas el procedimiento tranquilo. En este orden:

1. Dashboard de Supabase → **Settings → API Keys** → la clave expuesta → **Revoke**. A partir de ese momento no vale, aunque la app se caiga.
2. Crea la clave nueva (paso 1) y ponla en su sitio (paso 2). La app estará caída entre los dos pasos: son minutos.
3. Revisa qué se hizo con ella:
   ```sql
   -- Escrituras recientes en flowpilot que no cuadren con el uso normal
   select id, workspace_id, actor_id, action, target_type, created_at
     from flowpilot.audit_log
    where created_at > now() - interval '30 days'
    order by created_at desc;

   -- Documentos y ejecuciones creados en el periodo sospechoso
   select id, workspace_id, status, created_at from flowpilot.documents
    where created_at > now() - interval '30 days' order by created_at desc;
   ```
   Y en el Dashboard → **Logs** → API, filtrando por la clave revocada.
4. Avisa a Vidal **el mismo día**: la clave alcanza datos de las apps de clientes en producción, no solo FlowPilot. Si hay indicios de uso ajeno, es un incidente que hay que comunicar, no solo arreglar.
5. Entrada en `docs/journal/` con qué se expuso, cuándo, por dónde y qué se revisó. **Nunca el valor.**

## 1. Crear la clave nueva (sin parada)

1. Dashboard → **Settings → API Keys** → **Secret keys** → **Create new secret key**.
2. Nómbrala con la fecha, por ejemplo `flowpilot_dev_2026_11`. Así se sabe cuál es cuál cuando haya dos.
3. Cópiala una sola vez al gestor de contraseñas. No la pegues en ningún chat ni en ningún archivo del repo.

Deja la vieja **activa**: las dos valen a la vez, y así no hay parada.

## 2. Cambiarla donde se usa

| Dónde | Qué hacer |
|---|---|
| `.env.local` (PC de Vidal) | Sustituir `SUPABASE_SERVICE_ROLE_KEY` y reiniciar la app (`Ctrl+C`, `npm run build`, `npm start`) |
| Vercel (cuando esté desplegado) | **Settings → Environment Variables** → `SUPABASE_SERVICE_ROLE_KEY` → cambiar en Production y Preview → **Redeploy** (las variables no se recargan en caliente) |
| `docker/.env` | **No aparece.** Ni n8n ni el worker reciben nunca esta clave (constitución §2.3): solo hablan con la API por token |

Si un día aparece en `docker/.env`, es un fallo: quítala y rota.

## 3. Comprobar que la nueva funciona

- [ ] `GET http://localhost:3100/api/health` responde `{"status":"ok"}` (no toca la clave, solo confirma que la app arrancó).
- [ ] Entra en `/panel`: se listan los espacios (eso usa la sesión del usuario, no la clave).
- [ ] Sube un PDF a mano en `/panel/[id]`: la subida a Storage y la fila en `documents` **sí** usan la clave.
- [ ] Abre el PDF de un documento: el enlace firmado también la usa.
- [ ] Mira que el worker no registre `401` ni `500` (`docker compose -f docker/compose.dev.yml logs worker`).

Si algo falla, vuelve a poner la clave vieja en `.env.local` y reinicia: sigue activa, así que la vuelta atrás es inmediata.

## 4. Revocar la vieja

1. Espera a que lleve **24 horas** sin usarse: Dashboard → **Settings → API Keys** mantiene un indicador de último uso por clave. Compruébalo ahí antes de revocar.
2. Cuando el indicador no se mueva: **Revoke** en la clave vieja.
3. Repite el paso 3 completo. Si algo se rompe, significa que quedaba un componente usándola (un despliegue de Vercel sin redeploy, una ventana de terminal antigua): vuelve a crear una clave y arréglalo.
4. En el gestor de contraseñas, marca la vieja como retirada con la fecha.
5. Entrada en `docs/journal/`: qué se rotó y cuándo, sin el valor.

## 5. Lo que no hay que hacer

- **No rotar el JWT secret del proyecto** para rotar esta clave. Eso invalidaría a la vez `anon` y `service_role` heredadas, firmaría de nuevo los tokens de sesión y afectaría a **todas** las apps del proyecto compartido. Es una decisión de Vidal y no cabe en este runbook.
- **No desactivar** las claves heredadas `anon` y `service_role` todavía: el cliente del navegador usa la `anon` heredada (apuntado en `MEMORY.md` → pendiente de crear la publishable key propia `flowpilot`).
- **No reutilizar** una clave revocada ni dejar dos claves activas más tiempo del necesario.
- **No escribir la clave** en un ticket, en un chat, en un commit o en un log. Si alguna vez pasa, es una exposición: ve al paso 0.

## 6. Señales de que la clave está mal puesta

| Síntoma | Causa probable |
|---|---|
| La app no arranca: «Variables de entorno inválidas o ausentes: SUPABASE_SERVICE_ROLE_KEY» | Variable vacía o con comillas |
| Subir un PDF da «no se pudo guardar» y el log dice `storage` | Clave revocada o de otro proyecto |
| `401`/`403` de Supabase en los pasos `extract` o `validate` | Clave revocada mientras la app seguía levantada |
| Todo funciona en local y falla en Vercel | Variable cambiada pero sin redeploy |

---
© 2026 VIDAL ECOSYSTEM.
