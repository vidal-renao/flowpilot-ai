# Tests · FlowPilot AI

| Carpeta | Qué prueba | Obligatorio antes de |
|---|---|---|
| `rls/` | Aislamiento entre espacios: ningún rol ve ni escribe datos de otro espacio; `anon` no ve nada | Cada migración con tablas |
| `contract/` | Salidas de IA (OpenAI y Claude) contra el esquema Zod común, con PDFs de muestra sin datos reales | Cambios en `lib/ai/` |
| `validation/` | IVA suizo, IBAN con checksum, duplicados, cambio de IBAN | Cambios en `lib/validation/` |
| `unit/` | Esquemas Zod de entorno y utilidades puras | Cada PR (CI) |
| `e2e/` | Webhook → n8n → revisión → CSV | Puerta 1 |

Regla: nunca datos personales reales en fixtures.

---
© 2026 VIDAL ECOSYSTEM.
