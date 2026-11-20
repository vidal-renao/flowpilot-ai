# Runbook · Desplegar FlowPilot AI en Vercel

Constitución §1.3: se despliega cuando Vidal lo pide. ADR-0012 decisión 3 autoriza el plan **Hobby**.

> **Aviso de licencia.** Hobby es solo para uso no comercial. En cuanto haya un cliente de pago hay que
> pasar a Pro (unos 20 $ al mes). No se contrata nada sin el OK de Vidal.

## 1. Qué se despliega y qué no

| Componente | Dónde vive |
|---|---|
| Aplicación Next.js (panel, webhooks, `/steps/*`, export CSV) | Vercel |
| Base de datos, Storage, Auth, Edge Function `flowpilot-embed` | Supabase Zúrich (ya desplegado) |
| n8n, Postgres de n8n y el worker de la cola | **Siguen en local**, en el PC de Vidal |

Consecuencia: en Vercel la aplicación recibe y guarda documentos, pero nada los procesa mientras el
`docker compose` de Vidal no esté encendido y apuntando a la URL de Vercel. Llevar n8n a un VPS es B12.

**Apuntando a la URL de Vercel significa en los dos sitios, no solo uno** (hallazgo 2026-11-20: el
worker llevaba una semana sin procesar nada porque solo se había corregido el primero):
- `docker/.env`: `API_BASE_URL` del `worker`, hacia la URL de producción.
- Los nodos `HTTP Request` de `n8n/workflows/documents-a.json` y `errors-c.json`, que llaman de
  vuelta a `/api/steps/*`, `/api/executions/*/failed` y `/api/engine-errors`. Estos viven en la base
  de datos propia de n8n (el contenedor `postgres`), no se leen en caliente de la carpeta montada:
  tras cambiar el JSON del repo hay que **volver a importarlo en la interfaz de n8n** (o editar a mano
  esos nodos) para que el workflow ya importado recoja la URL nueva.

## 2. Límites de la plataforma, ya resueltos en el código

| Límite | Cómo se resuelve |
|---|---|
| El cuerpo de una petición no puede pasar de 4,5 MB | `next.config.ts` baja `bodySizeLimit` a 4,4 MB cuando detecta Vercel, y `lib/env.ts` **no deja arrancar** con `WEBHOOK_MAX_FILE_MB` mayor que 4. En local se mantienen los 10 MB |
| Las funciones corren en `iad1` (Virginia) por defecto | `vercel.json` fija `fra1` (Fráncfort, la región de Vercel más cercana). **Vercel no tiene región en Suiza**: `zrh1` no existe y rompía el despliegue (error «Invalid region selector», 2026-11-13). Con `fra1` el PDF se procesa en la UE, fuera de Suiza: aceptable solo con documentos de prueba (ADR-0014). Antes de facturas reales hay que decidirlo (SECURITY RR-17) |

Para aceptar facturas de más de 4 MB habría que subirlas del navegador a Storage con una URL firmada,
sin pasar por la función. Queda anotado como mejora, no es del MVP.

## 3. Variables de entorno

En el panel de Vercel, en Settings → Environment Variables.

> **Las secretas solo en Production.** Un Preview se genera con cada rama y pull request: si lleva la
> `service_role` de producción, cualquier despliegue de prueba puede leer y escribir los datos reales
> (auditoría 2026-11-12). Las variables públicas y de configuración pueden ir también en Preview, pero
> sin las secretas un Preview no arranca, y es lo esperado. Si hace falta probar ramas, usar un
> proyecto Supabase desechable con sus propias claves, nunca el de Zúrich.

### Públicas (las puede poner cualquiera)

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://upuhppsbolpdpaighzfq.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | La clave publicable del proyecto |

### Secretas (**las pone Vidal, nunca se escriben en un chat ni en el repo**)

| Variable | De dónde sale |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta `flowpilot_dev` del Dashboard de Supabase. Lo ideal es crear una propia para producción |
| `FLOWPILOT_SECRETS_KEY` | **La misma que hay en `.env.local`.** Si se pone otra, los secretos de webhook ya cifrados quedan ilegibles y hay que rotarlos con `docs/runbooks/rotar-clave-secretos.md` |
| `FLOWPILOT_SERVICE_TOKEN` | La misma que usa n8n en `docker/.env` |
| `FLOWPILOT_WORKER_TOKEN` | La misma que usa el worker en `docker/.env` |
| `FLOWPILOT_MAINTENANCE_TOKEN` | Propia de la purga por retención; distinta de las dos anteriores. Sin ella, `POST /api/maintenance/purge` rechaza todo |

### De configuración

| Variable | Valor en Vercel | Por qué |
|---|---|---|
| `AI_PROVIDER` | `local` | Lee el PDF sin coste (ADR-0012) |
| `AI_MIN_CONFIDENCE` | `0.8` | Umbral de revisión |
| `WEBHOOK_MAX_FILE_MB` | `4` | Obligatorio: ver §2 |
| `WEBHOOK_TIMESTAMP_WINDOW_S` | `300` | |
| `WEBHOOK_RATE_LIMIT_PER_MIN` | `60` | |
| `N8N_WEBHOOK_BASE_URL` | La URL pública del n8n de Vidal, o dejarla en local | Sin n8n accesible, los documentos se quedan en cola. Es lo esperado hasta B12 |
| `NTFY_URL` | Opcional | Si se pone, el tema debe ser largo y aleatorio (pendiente S2) |

Faltando cualquier variable obligatoria, la aplicación **no arranca**: `lib/env.ts` las valida todas y
falla con el nombre de la que falta. Es a propósito.

## 4. Desplegar

1. Comprueba que `main` está en verde en la CI.
2. En Vercel, importa el repositorio `vidal-renao/flowpilot-ai`. Framework: Next.js, detectado solo.
3. Pon las variables de la §3 **antes** del primer despliegue.
4. En Vercel, Settings → Deployment Protection → **«Vercel Authentication» debe estar desactivada
   para Production** (puede quedar activa en Preview). Si está activa en Production, toda petición
   sin sesión de Vercel recibe 401 antes de llegar a la aplicación — incluidos los webhooks de
   clientes y las llamadas del worker (hallazgo 2026-11-20, SECURITY RR-20). No es una excepción que
   se marque y se olvide: es un paso de este checklist, porque un futuro proyecto nuevo en Vercel
   puede volver a traerla activada por defecto.
5. Despliega **desde `main`, nunca con `vercel deploy --prod` sobre un checkout local sin comprobar
   antes `git log -1` y `git status`** (hallazgo 2026-11-20: un despliegue manual mandó a producción
   un commit de una rama de hace meses). La vía normal es un push a `main`, que dispara la CI; usar
   el CLI a mano solo para forzar que un cambio de variables de entorno surta efecto ya, y siempre
   verificando después el `githubCommitSha` del despliegue resultante.
6. Lanza el despliegue y espera a que termine.

## 5. Comprobar que quedó bien

En este orden, y parando en el primero que falle:

1. `GET /api/health` responde `200`.
2. La portada carga con estilos.
3. `/login` deja entrar con una cuenta real.
4. El panel lista los espacios de esa cuenta y ninguno más.
5. La bandeja de revisión muestra los documentos pendientes y el PDF se ve incrustado.
6. El CSV se descarga y Excel lo abre con las columnas separadas.
7. En los registros de Vercel no aparece ningún dato de factura: solo ids, códigos y duraciones
   (constitución §5.4). Si aparece algo más, es un fallo de seguridad: para y arréglalo.
8. En Supabase, los Advisors no muestran hallazgos nuevos.

## 6. Después del despliegue

- Deja el estado final por escrito, como pide la constitución §1.3.
- Anota la URL en `MEMORY.md`.
- Si n8n sigue en local, díselo a quien vaya a probarlo: los documentos entrarán y se quedarán en cola.

Para deshacer un despliegue, `docs/runbooks/revertir.md`.

---
© 2026 VIDAL ECOSYSTEM.
