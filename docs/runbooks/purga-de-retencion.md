# Runbook · Purga por retención (90 días)

Cumple ADR-0005 y la constitución §5.5. **Borra datos y no hay vuelta atrás.** Antes de la primera pasada real, lee este runbook entero.

- Migración: `supabase/migrations/20261112120000_retention_purge.sql` (versión `20261112120000`).
- Ruta: `POST /api/maintenance/purge`, protegida por `FLOWPILOT_MAINTENANCE_TOKEN`, un token propio (distinto del de n8n y del worker). Sin él configurado, la ruta rechaza todo.
- Funciones: `flowpilot.purge_expired`, `flowpilot.mark_storage_purged`, `flowpilot.retention_candidates`, `flowpilot.retention_expired_executions`. **Solo `service_role`.**

## 1. Qué borra y qué no

| Dato | Plazo | Qué se hace |
|---|---|---|
| `documents.extracted`, `.reviewed`, `.validation`, `.confidence` | `retention_days` del espacio (90 por defecto, 30–365) desde `reviewed_at` | Se ponen a **null** |
| PDF en el bucket `flowpilot-documents` | Igual | Se **borra el objeto**; la ruta sigue en la fila |
| `executions`, `execution_steps`, `ai_calls`, `jobs` | 12 meses fijos desde `executions.created_at` | Se **borra la fila** de la ejecución; lo demás cae por cascada |
| Metadatos del documento (nombre, tamaño, SHA-256, estado, quién lo subió) | — | **Se conservan**, sin plazo |
| `audit_log` | — | **No se toca.** Es solo inserción y sus triggers bloquean el borrado incluso al dueño. ADR-0005 pide purgarlo a los 12 meses: contradicción abierta, ver `docs/SECURITY.md` §6.1 |
| Documentos en `revision`, `recibido`, `extrayendo` o `fallido` | — | **No se tocan**, por viejos que sean: no son estados terminales |
| Leads | — | No existe la tabla todavía (ADR-0004: el primer destino es CSV) |

Consecuencia buscada: a partir del plazo, la detección de duplicados ya no ve las facturas viejas, porque ya no quedan datos que comparar. Es minimización, no un fallo.

Solo se purgan documentos en estado **`aprobado`** o **`rechazado`**, y ejecuciones en **`completado`** o **`fallido`** que no tengan un trabajo `pending` ni `running`.

## 2. Antes de la primera pasada: ver qué se borraría

Siempre en seco primero. La prueba en seco no escribe nada, **tampoco auditoría**.

```powershell
$token = "<FLOWPILOT_MAINTENANCE_TOKEN>"   # del gestor de contraseñas, nunca pegado en un archivo
curl.exe -s -X POST http://localhost:3100/api/maintenance/purge `
  -H "authorization: Bearer $token" -H "content-type: application/json" `
  -d '{\"dryRun\": true}'
```

Respuesta:

```json
{"dryRun":true,"documentsCleared":3,"executionsDeleted":0,"storageDeleted":0,"storagePending":3}
```

- `documentsCleared`: cuántos documentos se vaciarían.
- `executionsDeleted`: cuántas ejecuciones se borrarían.
- `storagePending`: cuántos PDF se borrarían del bucket.

Para verlos uno a uno, en el SQL Editor del Dashboard:

```sql
select c.id, c.workspace_id, c.expired_at, c.purged_at, c.storage_purged_at
  from flowpilot.retention_candidates(null, null) c
 order by c.expired_at;

select * from flowpilot.retention_expired_executions(null, null);
```

Comprueba antes de seguir:
- [ ] Ningún documento de la lista debería seguir ahí (por ejemplo, uno aprobado por error hace meses y que aún hace falta).
- [ ] Lo que esté exportado a contabilidad, ya está exportado (`exported_at` no nulo). **El CSV es el archivo del cliente, no FlowPilot** (ADR-0005).
- [ ] Hay copia de seguridad reciente del proyecto (Dashboard → Database → Backups).

## 3. La pasada real

```powershell
curl.exe -s -X POST http://localhost:3100/api/maintenance/purge `
  -H "authorization: Bearer $token" -H "content-type: application/json" `
  -d '{\"limit\": 100}'
```

- `limit`: máximo de documentos y de ejecuciones por pasada (por defecto 500, techo 5000). Para la primera pasada usa 100 y revisa el resultado.
- `workspaceId`: opcional, para purgar un solo espacio.

Respuesta:

```json
{"dryRun":false,"documentsCleared":3,"executionsDeleted":0,"storageDeleted":3,"storagePending":0}
```

`storagePending` > 0 significa que algún PDF no se pudo borrar del bucket. **No es grave y no hay que arreglar nada a mano**: ese documento sigue siendo candidato y la pasada siguiente lo vuelve a intentar. El orden es a propósito: primero se borra el objeto, después se marca.

Después:
- [ ] Una entrada por espacio en la auditoría:
  ```sql
  select workspace_id, action, details, created_at
    from flowpilot.audit_log
   where action like 'retention.%'
   order by created_at desc limit 20;
  ```
- [ ] La segunda pasada seguida devuelve `documentsCleared: 0` (es idempotente).

## 4. Programarla

Hoy se dispara a mano. ADR-0005 pide un job diario. Dos formas, en orden de preferencia:

### `pg_cron` (recomendado)

La extensión **ya está instalada** en el proyecto, así que no hay nada nuevo que contratar. Hay que llamar a la ruta HTTP, no solo a la función, porque el borrado del objeto en Storage no se puede hacer desde SQL.

Para programar solo la parte de base de datos (los PDF quedarían pendientes hasta la siguiente llamada a la ruta):

```sql
-- Programar: todos los días a las 03:15 hora de Zúrich (01:15 UTC en invierno).
-- Ejecutar en el SQL Editor, con el OK de Vidal. No lo hace ningún agente.
select cron.schedule(
  'flowpilot-purge-expired',
  '15 1 * * *',
  $$select flowpilot.purge_expired(null, 500, false)$$
);

-- Comprobar:
select jobid, jobname, schedule, command, active from cron.job where jobname = 'flowpilot-purge-expired';
select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'flowpilot-purge-expired')
 order by start_time desc limit 10;

-- Quitar:
select cron.unschedule('flowpilot-purge-expired');
```

Importante: con esto los objetos de Storage **no** se borran. Hay que llamar además a `POST /api/maintenance/purge` (que repasa los pendientes) o programar la llamada HTTP, que es la opción completa:

```sql
-- Opción completa: pg_cron + pg_net llamando a la ruta, que purga Y borra los PDF.
-- Exige pg_net instalado y guardar el token en un sitio seguro: NO escribirlo en el comando del cron,
-- porque `cron.job.command` es legible por quien pueda leer esa tabla.
-- Decisión pendiente de Vidal: ver docs/SECURITY.md RR-11 (token propio de mantenimiento).
```

### n8n (alternativa sin SQL)

Un workflow con un nodo *Schedule Trigger* diario y un *HTTP Request* a `POST /api/maintenance/purge` con la cabecera `Authorization: Bearer <FLOWPILOT_MAINTENANCE_TOKEN>`. El token se guarda como credencial de n8n, nunca dentro del JSON del workflow (constitución §2.3 y el test que lo comprueba).

Contra: n8n hoy corre en el PC de Vidal, así que la purga no se ejecutaría con el portátil apagado.

## 5. Antes de aplicar la migración en Zúrich

La migración **no está aplicada**. Es aditiva (dos columnas, dos índices, cuatro funciones y un `check` ampliado), pero crea funciones que borran, así que:

- [ ] `npm run test:rls` en verde (incluye `tests/rls/retention.test.ts`, 23 tests).
- [ ] Aplicarla con el OK de Vidal.
- [ ] Comprobar los privilegios en Zúrich, igual que se hizo con la 0009 y la 0010:
  ```sql
  select p.proname, r.rolname, has_function_privilege(r.rolname, p.oid, 'execute') as puede
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join (values ('anon'),('authenticated'),('service_role')) as r(rolname)
   where n.nspname = 'flowpilot'
     and p.proname in ('purge_expired','mark_storage_purged','retention_candidates','retention_expired_executions')
   order by p.proname, r.rolname;
  ```
  Tiene que salir `false` para `anon` y `authenticated`, y `true` solo para `service_role`.
- [ ] Primera pasada **en seco** y revisada antes de cualquier pasada real.
- [ ] Revisar los Advisors de seguridad tras aplicar.

## 6. Si algo sale mal

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `401` | Token incorrecto o se usó el de n8n o el del worker | La purga va con `FLOWPILOT_MAINTENANCE_TOKEN`, no con `FLOWPILOT_SERVICE_TOKEN` |
| `400` | Cuerpo que no cumple el esquema (`workspaceId` no es un uuid, `limit` fuera de rango) | Corrige el cuerpo |
| `500` y nada borrado | La migración no está aplicada, o la función devolvió algo inesperado | Comprueba que existe `flowpilot.purge_expired`; el servicio no purga a medias cuando el resultado no cuadra |
| `storagePending` sigue subiendo pasada tras pasada | El bucket no responde o la clave `service_role` está revocada | `docs/runbooks/rotar-service-role.md` §6 |
| Se purgó algo que no tocaba | Un `retention_days` demasiado corto en ese espacio | Los datos **no se recuperan** salvo desde una copia de seguridad del proyecto. Sube `retention_days` del espacio y avisa a Vidal |

## 7. Lo que no hay que hacer

- No llamar a `flowpilot.purge_expired` desde el SQL Editor «para probar» sin `p_dry_run = true`.
- No subir el `limit` a 5000 en la primera pasada.
- No intentar borrar de `audit_log`: fallará con `42501` y está bien que falle.
- No purgar antes de que el cliente tenga su CSV: FlowPilot no es su archivo contable, pero tampoco se le quita lo que aún no se ha llevado.

## Embeddings

La purga borra también el vector del documento (`flowpilot.document_embeddings`): lleva el nombre del proveedor
y las descripciones de las líneas, así que caduca con los datos extraídos.

---
© 2026 VIDAL ECOSYSTEM.
