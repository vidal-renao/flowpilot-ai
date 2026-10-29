# ADR-0002 · Base de datos: schemas propios en el proyecto Supabase de Zúrich

- **Estado:** Aceptado
- **Fecha:** 2026-10-29
- **Decide:** Vidal Reñao Lopelo

## Contexto
Plan free con 2 proyectos activos; un proyecto aparte exige Pro (de pago) o pausar uno. Criterio de Vidal: meterlo donde haya más espacio, con su propio schema.

Medición del 2026-10-29 (límite free: 500 MB de BD, 1 GB de Storage):

| Proyecto | Región | BD | Storage |
|---|---|---|---|
| `upuhppsbolpdpaighzfq` | eu-central-2 (Zúrich) | 37 MB | 22 MB (75 objetos) |
| `focgfmhgfmhmcbywwsej` (Ticket System) | eu-west-1 (Irlanda) | 56 MB | 6 MB (21 objetos) |

## Decisión
- Schema **`flowpilot`** en `upuhppsbolpdpaighzfq`: más espacio libre de BD (el límite que importa) y **datos en Suiza**, argumento de venta y de nDSG.
- Schema **`n8n`** para la base interna del motor, con un rol propio (`flowpilot_n8n`) sin acceso a `public`, `flowpilot` ni otros schemas.
- En `dev`, n8n usa un Postgres local en docker compose; el schema `n8n` solo se usa en staging y prod (ADR-0006).
- Bucket de Storage privado `flowpilot-documents`.
- Ese proyecto ya aloja `aura_core`, `cuadrante`, `jobpilot`, `omnisciencia`, `opspilot`, `staypilot`: un schema por proyecto es ya la convención allí.

## Reglas (de la constitución)
- Nunca tocar `public` ni otros schemas; nada de triggers en `auth.users`.
- RLS activada y forzada en cada tabla de `flowpilot`.
- Cambios solo por migraciones en `supabase/migrations/`.
- `flowpilot` debe añadirse a los schemas expuestos de la Data API (ajuste del proyecto: requiere OK de Vidal al aplicarlo).

## Consecuencias
- (+) Sin coste; datos en CH; aislamiento lógico por schema y rol.
- (−) Comparte cuotas (BD, egress, conexiones) con apps de clientes en producción. Vigilar tamaño; la retención (ADR-0005) limita el crecimiento.
- (−) Un incidente de cuotas afectaría a otras apps. Plan de salida: migrar a proyecto propio cuando haya clientes de pago (Pro, con OK).

---
© 2026 VIDAL ECOSYSTEM.
