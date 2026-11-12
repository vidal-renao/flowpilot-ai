# Tests · FlowPilot AI

| Carpeta | Qué prueba | Obligatorio antes de |
|---|---|---|
| `rls/` | Aislamiento entre espacios: ningún rol ve ni escribe datos de otro espacio; `anon` no ve nada | Cada migración con tablas |
| `contract/` | Salidas de IA (OpenAI y Claude) contra el esquema Zod común, con PDFs de muestra sin datos reales | Cambios en `lib/ai/` |
| `validation/` | IVA suizo, IBAN con checksum, duplicados, cambio de IBAN | Cambios en `lib/validation/` |
| `unit/` | Esquemas Zod de entorno y utilidades puras | Cada PR (CI) |
| `e2e/` | Revisar → corregir → aprobar → rechazar → exportar, con Playwright | Cambios en `app/(app)/panel/**` o en el CSV |

## Tests de RLS en local
Necesitan un Postgres **desechable** (nunca Supabase; el test lo comprueba):
```powershell
docker run --rm -d --name flowpilot-rls -p 54329:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
$env:RLS_TEST_DATABASE_URL = "postgres://postgres@localhost:54329/postgres"
npm run test:rls
docker stop flowpilot-rls
```
`tests/rls/fixtures/supabase-stub.sql` simula lo mínimo de Supabase (roles `anon`/`authenticated`/`service_role`, `auth.users`, `auth.uid()`). Nunca se aplica en Supabase.

## E2E con Playwright (spec 005, T7)
```powershell
npm run test:e2e
```
`playwright.config.ts` levanta dos cosas: el **doble de Supabase** (`tests/e2e/stub/`, puerto
54330) y la aplicación en modo producción (`next build` + `next start -p 3100`). No hace falta
nada más: ni Docker, ni Supabase, ni `.env.local`. Un solo navegador, Chromium.

Nunca se habla con Supabase Zúrich: el proyecto es compartido y está en producción con apps de
clientes. Las pantallas de revisión son componentes de servidor, así que el navegador no hace
ninguna llamada a Supabase que se pudiera interceptar con `page.route`; el doble se pone por
debajo, en HTTP. Está explicado y demostrado en `docs/qa/2026-11-12-t7-e2e.md`.

Regla: nunca datos personales reales en fixtures.

---
© 2026 VIDAL ECOSYSTEM.
