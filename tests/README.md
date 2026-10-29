# Tests · FlowPilot AI

| Carpeta | Qué prueba | Obligatorio antes de |
|---|---|---|
| `rls/` | Aislamiento entre espacios: ningún rol ve ni escribe datos de otro espacio; `anon` no ve nada | Cada migración con tablas |
| `contract/` | Salidas de IA (OpenAI y Claude) contra el esquema Zod común, con PDFs de muestra sin datos reales | Cambios en `lib/ai/` |
| `validation/` | IVA suizo, IBAN con checksum, duplicados, cambio de IBAN | Cambios en `lib/validation/` |
| `unit/` | Esquemas Zod de entorno y utilidades puras | Cada PR (CI) |
| `e2e/` | Webhook → n8n → revisión → CSV | Puerta 1 |

## Tests de RLS en local
Necesitan un Postgres **desechable** (nunca Supabase; el test lo comprueba):
```powershell
docker run --rm -d --name flowpilot-rls -p 54329:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
$env:RLS_TEST_DATABASE_URL = "postgres://postgres@localhost:54329/postgres"
npm run test:rls
docker stop flowpilot-rls
```
`tests/rls/fixtures/supabase-stub.sql` simula lo mínimo de Supabase (roles `anon`/`authenticated`/`service_role`, `auth.users`, `auth.uid()`). Nunca se aplica en Supabase.

Regla: nunca datos personales reales en fixtures.

---
© 2026 VIDAL ECOSYSTEM.
