# Plan · Spec 001 · Fase 1 · Núcleo

Agente: `architect`. Fecha: 2026-11-02. Decisiones: ADR-0001 a ADR-0007.

## Hecho (2026-10-29/30)
Auth, espacios, roles, invitaciones, consentimiento de IA, `audit_log` (migraciones 0001–0005, 35 tests RLS).

## Bloques pendientes, en orden

| # | Bloque | Contenido | Agentes |
|---|---|---|---|
| B1 | **Entrada de documentos** | `sources`, `documents`, `executions`, `execution_steps`, `jobs`, `rate_limits`; webhook HMAC; subida manual; bucket; lista de documentos | `db`, `api`, `ui`, `qa` |
| B2 | Orquestación n8n | Worker de la cola, endpoints `/steps/*` con token de servicio, workflows A y C en JSON, reintentos 1/5/30 min | `api`, `n8n` |
| B3 | Extracción con IA | Adaptador OpenAI/Claude, esquema Zod de salida, `ai_calls` sin texto | `ai` |
| B4 | Validación suiza | IVA 8,1/2,6/3,8 %, IBAN, duplicados, cambio de IBAN | `validation` |
| B5 | Revisión y salida | Bandeja de revisión, panel de ejecuciones con «Reintentar», export CSV | `ui`, `api` |
| B6 | Puerta 1 | e2e, modelo de amenazas, vídeo para Upwork | `qa`, `security` |

## B1 en detalle

**Datos (migración 0006)**
- `sources`: espacio, nombre, `secret_ciphertext`, `secret_key_version`, estado (activa/desactivada), último uso.
- `documents`: espacio, fuente (null = subida manual), `storage_path`, nombre original, tamaño, `sha256` (duplicado de fichero), tipo (factura/presupuesto/pedido/desconocido), estado (`recibido` → `extrayendo` → `revision`/`aprobado`/`rechazado`/`fallido`), `extracted` (jsonb, null hasta B3), confianza.
- `executions` + `execution_steps`: una ejecución por documento; pasos sin datos personales.
- `jobs`: cola (`pending`, `running`, `done`, `failed`), próximo intento, bloqueo.
- `rate_limits` y `webhook_replays`: escritura solo desde el servidor.
- RLS forzada: miembros leen; escritura solo vía funciones o `service_role`.

**Entrada**
- `POST /api/webhooks/[sourceId]`: cuerpo = PDF crudo (`application/pdf`), cabeceras de ADR-0007, máx. `WEBHOOK_MAX_FILE_MB`, debe empezar por `%PDF-`. Responde `202 { executionId }`. Errores genéricos sin detalles.
- Subida manual (Server Action) con los mismos límites; solo propietario y editor.
- Orden: validar → guardar PDF → filas `documents` + `executions` + `jobs` → `202`. Si falla después de subir el PDF, se borra el objeto.

**Interfaz**
- `/panel/[id]`: sección «Entradas» (crear webhook → URL + secreto una vez, rotar, desactivar) y «Subir PDF».
- `/panel/[id]/documentos`: lista con estado y enlace firmado para ver el PDF.

**Criterios de salida de B1**
- Webhook con firma inválida, timestamp fuera de ventana, firma repetida, archivo > límite o no-PDF → rechazado sin guardar nada.
- Un miembro de otro espacio no ve documentos ni fuentes (tests RLS).
- El secreto nunca aparece en la base ni en logs.
- El job queda `pending` aunque n8n esté apagado.

## Variables de entorno nuevas
`FLOWPILOT_SECRETS_KEY` (32 bytes base64), `SUPABASE_SERVICE_ROLE_KEY` (la pone Vidal), `WEBHOOK_RATE_LIMIT_PER_MIN` (60).

---
© 2026 VIDAL ECOSYSTEM.
