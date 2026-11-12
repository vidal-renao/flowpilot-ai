# Runbook · Restaurar datos tras una pérdida

Constitución §6.5 y §6.6. **Estado honesto: hoy el proyecto Supabase está en el plan gratuito y no hay
copias ni restauración a un punto en el tiempo (PITR).** Este runbook dice qué se puede hacer ahora y
qué cambia cuando Vidal decida pagar. Nada de esto se ha probado con una restauración real: no hay
de dónde restaurar (§2).

## 1. Cuándo se usa

- Se borraron filas por error (una migración, una purga mal acotada, una acción de un usuario).
- Una migración dejó el schema `flowpilot` en mal estado.
- Hay que reconstruir tras un incidente de seguridad.

Lo primero es **parar la hemorragia**: pausa la purga programada, pon `AI_PROVIDER`/n8n en reposo si
siguen escribiendo, y no ejecutes ningún rollback de migración sin leerlo entero.

## 2. Qué hay hoy (plan gratuito)

| Pieza | Copia | Se puede restaurar |
|---|---|---|
| Filas del schema `flowpilot` | Ninguna automática | **No** |
| PDFs en Storage (`flowpilot-documents`) | Ninguna | **No** (los purgados por retención no vuelven a propósito) |
| Esquema (tablas, funciones, RLS) | `supabase/migrations/` en Git | **Sí**: se reaplican en orden sobre un proyecto vacío |
| Código y configuración | GitHub | Sí |
| Secretos | Los guarda Vidal (Vercel, `.env.local`) | Solo si Vidal los conserva; `FLOWPILOT_SECRETS_KEY` perdida = secretos de webhook ilegibles |

Consecuencia: con datos de clientes reales, **el plan gratuito no cumple §6.5**. No se acepta un
cliente real sin una de las dos opciones de §3.

## 3. Opciones (decisión y coste de Vidal)

- **A. Supabase Pro** (unos 25 $/mes por proyecto, **compartido con las otras apps**): copias diarias y, como complemento, PITR. Nada se contrata sin su OK.
- **B. Volcado propio**, sin coste: un job que ejecute `pg_dump --schema=flowpilot` y suba el resultado cifrado a un almacenamiento fuera de Supabase. Cubre las filas, no los PDFs. Requiere una cadena de conexión de solo lectura que Vidal crea; no se pega en el chat.

## 4. Procedimiento de restauración (cuando exista una copia)

1. **Restaurar siempre primero en un proyecto desechable**, nunca encima de Zúrich: el proyecto es compartido con apps en producción.
2. Comprobar el volcado: número de filas por tabla frente a lo esperado y `npm run test:rls` contra la copia.
3. Extraer solo las filas de `flowpilot` afectadas y reinsertarlas en Zúrich con una migración o un script revisado, **sin tocar `public` ni otros schemas**.
4. Reaplicar la RLS si se tocó: `select relname, relrowsecurity, relforcerowsecurity from pg_class where relnamespace = 'flowpilot'::regnamespace and relkind = 'r'` debe dar todo `true`.
5. Comprobar `audit_log`: debe seguir siendo solo inserción (los triggers de la migración 0004).
6. Escribir en `docs/journal/` qué se perdió, cuánto tiempo y cómo se evitará.

## 5. Prueba obligatoria antes del primer cliente

Una restauración real, medida: tiempo que tarda y filas recuperadas. Hasta que no se haga, este
runbook es una intención, no una garantía (constitución §6.5: «backups probados»).

---
© 2026 VIDAL ECOSYSTEM.
