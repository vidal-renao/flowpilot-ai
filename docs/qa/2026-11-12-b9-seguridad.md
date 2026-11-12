# QA · B9 · Seguridad y nDSG

- **Resultado:** modelo de amenazas entregado y purga por retención implementada y probada, **sin aplicar en Zúrich**. De los siete pendientes: 3 cerrados, 3 mitigados y 1 abierto (S4, lo cierra la auditoría de Vidal).
- **Fecha:** 2026-11-12 · **Agente:** `security` · Rama `feat/b9-seguridad`.
- **Revisor:** el mismo asistente que ha implementado los bloques anteriores. **No es una revisión independiente** (`AGENTS.md`).
- Ningún secreto real aparece en este documento, ni en los runbooks, ni en el código, ni en los logs.

## 1. Entregas

| Entrega | Archivo | Obligado por |
|---|---|---|
| Modelo de amenazas | `docs/SECURITY.md` | Constitución §5.6 |
| Runbook de `FLOWPILOT_SECRETS_KEY` | `docs/runbooks/rotar-clave-secretos.md` | S3, constitución §6.6 |
| Runbook de `SUPABASE_SERVICE_ROLE_KEY` | `docs/runbooks/rotar-service-role.md` | S3, constitución §6.6 |
| Runbook de la purga | `docs/runbooks/purga-de-retencion.md` | ADR-0005, constitución §6.6 |
| Migración de purga | `supabase/migrations/20261112120000_retention_purge.sql` | ADR-0005, S6 |
| Ruta de purga | `app/api/maintenance/purge/route.ts`, `lib/server/retention.ts` | S6 (Storage no se alcanza desde SQL) |
| Tests RLS | `tests/rls/retention.test.ts` (23) | Constitución §3.2 |
| Tests de la ruta y el servicio | `tests/unit/retention.test.ts` (10) | Plan 001 §4.1 |

## 2. Estado de S1 a S7

| # | Hallazgo | Estado | Evidencia y qué falta |
|---|---|---|---|
| **S1** | Los tokens están en las variables del contenedor: los ve quien pueda usar `docker inspect` | **Mitigado** (no se puede cerrar en dev) | Es inherente a `docker compose` con `env_file`. Documentado como RR-1 en `docs/SECURITY.md`. **Lo cierra B12**: Sealed Secrets en el repo y variables en Vercel (constitución §6.4). Mitigación ya en el repo: el worker corre `read_only`, con `cap_drop: [ALL]`, `no-new-privileges` y sin root, así que un proceso dentro del contenedor no gana nada nuevo; los tokens no dan acceso a Supabase, solo a la API |
| **S2** | Si `NTFY_URL` apunta a ntfy.sh público, cualquiera con el nombre del tema lee los avisos | **Mitigado** (no se puede cerrar en dev) | Comprobado en `lib/server/notify.ts`: los dos avisos llevan solo id de ejecución, código, id de ejecución de n8n e id de workflow. **Sin datos personales ni contenido de documentos.** Plan concreto: (1) antes de producción, tema de ≥32 caracteres aleatorios en `NTFY_URL`, que está en el `.env.local` de Vidal y no se ha verificado desde aquí; (2) en B12, ntfy propio con autenticación. RR-2 |
| **S3** | Sin runbook para `FLOWPILOT_SECRETS_KEY` ni `SUPABASE_SERVICE_ROLE_KEY` | **Cerrado** | `docs/runbooks/rotar-clave-secretos.md` y `docs/runbooks/rotar-service-role.md`, con pasos comprobables, verificación tras cada paso y vuelta atrás. Hallazgo nuevo al escribirlos: ver §4 |
| **S4** | Ninguna revisión de seguridad ha sido independiente | **Abierto** | No lo puede cerrar este agente: `AGENTS.md` dice que `security` no aprueba sus propios cambios, y este documento lo firma el mismo asistente. **Lo cierra la auditoría independiente de Vidal al final del MVP**, con contexto limpio y leyendo solo el diff y la spec. RR-3 |
| **S5** | Con un proveedor real, el PDF completo sale de Suiza | **Mitigado** (hoy no aplica) | Verificado en `lib/env.ts`: `AI_PROVIDER` es obligatoria y el `superRefine` **impide arrancar la app** con `openai` o `anthropic`. ADR-0012 añade el proveedor `local`, que lee el PDF sin salir de la máquina. Plan concreto antes de activar un proveedor externo: (1) DPA firmado con el proveedor; (2) consentimiento por espacio, que ya existe en la base (`workspaces.ai_external_consent_at/by`, sellado por trigger) y ya se comprueba antes de llamar (test de B3); (3) aviso en la política de privacidad. RR-4 |
| **S6** | `documents.extracted` guarda datos de la factura (IBAN, importes) sin purga | **Cerrado en código, pendiente de aplicar** | Migración `20261112120000_retention_purge.sql` + `POST /api/maintenance/purge` + 23 tests RLS + 10 tests de ruta, todos en verde. **La migración no está aplicada en Zúrich: la aplica Vidal** (lista de comprobación en el runbook §5) |
| **S7** | Un proveedor que cambia de banco legítimamente queda en `fail`; B5 debía mostrar el motivo | **Cerrado** | El revisor ve el motivo dos veces: (1) en la lista de reglas, `app/(app)/panel/[id]/revision/[docId]/page.tsx:82` con `ruleMessage(rule)`; (2) como casilla de confirmación obligatoria, misma pantalla línea 101 → `review-form.tsx:90-99`. El texto está en `lib/review/messages.ts:15-18`: «El IBAN es distinto del de la última factura de este proveedor. Confírmalo con el proveedor antes de aprobar.» Además `flowpilot.review_document` rechaza la aprobación si el error no está confirmado (`unconfirmed_errors`) y exige un motivo de 3 a 200 caracteres |

Resumen: **cerrados** S3, S6 (en código) y S7. **Mitigados con plan escrito** S1, S2 y S5. **Abierto** S4.

## 3. Qué borra la purga y qué no

| Dato | Plazo | Acción |
|---|---|---|
| `documents.extracted`, `.reviewed`, `.validation`, `.confidence` | `workspaces.retention_days` (90 por defecto, 30–365) desde `reviewed_at` | A `null` |
| PDF en `flowpilot-documents` | Igual | Objeto borrado; la ruta se queda en la fila |
| `executions` terminales y, por cascada, `execution_steps`, `ai_calls`, `jobs` | 12 meses fijos | Fila borrada |
| Metadatos del documento | sin plazo | Se conservan (ADR-0005) |
| `audit_log` | — | **No se toca** (ver §5) |
| Documentos en `revision`, `recibido`, `extrayendo`, `fallido` | — | **No se tocan** |
| Leads y vectores de embeddings | — | No existen todavía |

Garantías de que un borrado no se va de las manos:
- `p_dry_run = true` cuenta sin escribir nada, tampoco auditoría.
- Límite por pasada: 500 por defecto, techo 5000.
- Solo estados terminales; nunca una ejecución `en_cola`, `en_curso` o con trabajo `pending`/`running`.
- Idempotente: `purged_at` y `storage_purged_at` evitan repetir trabajo.
- El PDF se borra **antes** de marcarlo: si Storage falla, el documento sigue siendo candidato y la pasada siguiente lo reintenta.
- Una entrada en `audit_log` por lote y por espacio (`retention.purged`, `retention.storage_purged`).
- `anon` y `authenticated` no pueden ejecutar ninguna de las cuatro funciones.

## 4. Hallazgo nuevo de este bloque

**La rotación de `FLOWPILOT_SECRETS_KEY` no está soportada por el código.** `lib/secrets.ts` construye el llavero con una sola clave (`CURRENT_KEY_VERSION = 1`), así que cambiar la variable deja **todos** los secretos de webhook ilegibles: no hay ventana con dos claves como en los tokens de servicio. El runbook lo resuelve con un guion de un solo uso que descifra con la clave vieja y vuelve a cifrar con la nueva, y el guion comprueba cada fila antes de escribirla.

Arreglo propuesto, fuera del ámbito del agente `security`: soportar `FLOWPILOT_SECRETS_KEY_PREVIOUS` y la versión 2 en el llavero, para que la rotación sea como la de los tokens. Es tarea del agente `api` con su ADR. Queda como RR-9.

## 5. Contradicciones entre ADR-0005 y el schema

Las seis están en `docs/SECURITY.md` §6. Las dos que necesitan una decisión de Vidal:

1. **Auditoría a los 12 meses.** ADR-0005 pide purgar `audit_log` «por job con rol dedicado». La migración 0004 pone triggers `before delete` y `before truncate` que fallan con `42501` **sin mirar quién llama** (probado: ni siquiera `service_role` puede borrar), y la constitución §5.3 dice «solo inserción» sin excepciones. **No se ha forzado.** Hay que decidir con un ADR: o la auditoría se conserva sin plazo, o se crea un rol dedicado y los triggers lo exceptúan.
2. **Metadatos sin plazo.** ADR-0005 dice que los campos extraídos «se vacían; quedan metadatos», pero no pone plazo a esos metadatos (nombre del archivo, tamaño, SHA-256, quién lo subió). Hoy se conservan para siempre. Si nDSG exige un plazo también para eso, es otra decisión.

Las otras cuatro se han resuelto interpretando ADR-0005 y queda escrito cómo: `completado` es estado de ejecución y en documentos los terminales son `aprobado` y `rechazado`; los leads no tienen tabla; el plazo configurable solo aplica a documentos; los vectores de embeddings llegarán con B11.

## 6. Comprobaciones ejecutadas

| Comprobación | Resultado |
|---|---|
| `npm run lint` | verde |
| `npm run typecheck` | verde |
| `npm test` | verde (incluye los 10 tests nuevos de la ruta y el servicio) |
| `npm run test:rls` | verde, 163 tests (23 nuevos) contra Postgres desechable en el puerto 54331 |
| `npm run build` | verde |
| Control: quitar el filtro de estado terminal en `retention_candidates` | **Falla** el test «no toca documentos que siguen en revisión ni fallidos» |
| Control: fijar el plazo a 90 días en vez de leer `retention_days` | **Falla** el test «respeta el `retention_days` propio de cada espacio» |
| `anon` y `authenticated` ejecutando las cuatro funciones | `42501` en los cuatro casos |
| `service_role` borrando de `audit_log` | `42501`, como debe ser |
| Logs de la purga | Solo contadores; `console.error` únicamente cuando queda un objeto de Storage pendiente |
| Revisión de los archivos nuevos buscando secretos | Ninguno: los runbooks usan marcadores `<FLOWPILOT_WORKER_TOKEN>` y comandos que generan la clave en la máquina de Vidal |

## 7. Pendiente tras B9

1. **S4**: auditoría independiente de Vidal (cierra también las revisiones de B2, B3 y B4).
2. Aplicar `20261112120000_retention_purge.sql` en Zúrich con la lista del runbook §5. **No la aplica ningún agente.**
3. ADR para las dos contradicciones de §5.
4. Programar la purga con `pg_cron` (la extensión ya está instalada en el proyecto): sentencia exacta en el runbook §4. No la programa ningún agente.
5. Antes del primer cliente: Sealed Secrets (RR-1), token propio de mantenimiento (RR-11), cuota de Storage por espacio (RR-13), DPA si se activa un proveedor externo (RR-4).
6. Decidir qué hacer con un documento que se queda meses en `revision`: hoy conserva sus datos sin plazo (RR-6).

---
© 2026 VIDAL ECOSYSTEM.
