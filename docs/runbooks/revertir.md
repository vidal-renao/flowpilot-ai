# Runbook · Revertir un despliegue

Para cuando una versión en producción está rota. Lo primero es dejar de hacer daño; investigar viene después.

## 1. Volver a la versión anterior (menos de un minuto)

En Vercel, Deployments → el último despliegue que funcionaba → **Promote to Production**.

Vercel no reconstruye nada: reutiliza la compilación que ya existía, así que el cambio es inmediato.
Comprueba después `GET /api/health` y entra al panel.

Esto deshace **el código**. No deshace nada de lo que esté en la base de datos.

## 2. Qué no vuelve atrás solo

| Cosa | Qué pasa al revertir | Qué hacer |
|---|---|---|
| Migraciones de Supabase | Siguen aplicadas | Cada migración lleva su rollback comentado al final. Ejecútalo **solo** tras leerlo entero: algunos borran datos |
| Documentos subidos y sus datos extraídos | Se quedan | Nada. Es lo correcto |
| Documentos ya purgados por retención | No se recuperan | Nada: el borrado es definitivo y así se diseñó |
| Variables de entorno | Se quedan como estén | Si el fallo era una variable, corrígela y vuelve a desplegar |
| Edge Function `flowpilot-embed` | Sigue desplegada | Es independiente de Vercel. Para volver atrás, despliega otra vez el código de `supabase/functions/` |

**Regla:** una versión nueva con una migración nueva solo es reversible si el rollback de esa migración
es seguro. Antes de desplegar algo que borre o cambie columnas, léelo y decídelo con Vidal.

## 3. Si el problema es la base de datos, no el código

Revertir en Vercel no arregla nada. Según el caso:

- **Una función de Supabase da error**: vuelve a crearla con el `create or replace` de la migración anterior.
- **Una política de RLS deja ver de más**: es un incidente de seguridad. Quita la política, comprueba con
  `npm run test:rls` contra un Postgres desechable, y solo entonces vuelve a ponerla corregida.
- **Se han borrado datos**: Supabase guarda copias diarias según el plan. En el plan gratuito **no hay
  restauración a un punto en el tiempo**, así que lo que no esté en una copia no vuelve.

## 4. Mientras tanto

n8n y el worker corren fuera de Vercel. Si la aplicación está caída, el worker reintentará y los
documentos se quedarán en cola: no se pierde nada (constitución §4.4). Si la caída va a ser larga,
para el `docker compose` para que no gaste intentos.

## 5. Cuando pase

Escribe en `docs/journal/` qué pasó, cómo se vio, qué lo causó y qué lo evitaría. Sin eso, el mismo
fallo vuelve.

---
© 2026 VIDAL ECOSYSTEM.
