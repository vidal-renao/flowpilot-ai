# Tareas · Spec 001

Estado: `[ ]` pendiente · `[~]` en curso · `[x]` hecho. Un agente por tarea.

## B1 · Entrada de documentos
- [x] T1 `db` · Migración 0006 (tablas, RLS, funciones) + tests RLS
- [x] T2 `api` · `lib/crypto/secrets.ts` (AES-256-GCM) + tests
- [x] T3 `api` · `lib/webhook/verify.ts` (HMAC, ventana, PDF) + tests
- [x] T4 `api` · `lib/supabase/admin.ts` (service_role, server-only) y bucket `flowpilot-documents`
- [x] T5 `api` · `POST /api/webhooks/[sourceId]` (ingesta común con T6)
- [x] T6 `api` · Subida manual (Server Action)
- [x] T7 `ui` · «Entradas» en `/panel/[id]` (crear, rotar, desactivar webhook)
- [x] T8 `ui` · `/panel/[id]/documentos` con enlace firmado
- [x] T9 `qa` · Script `scripts/send-webhook.mjs` para firmar y enviar un PDF de prueba
- [x] T10 `db` · Aplicar 0006 en Zúrich (OK de Vidal; versión 20261105225600)
- [x] T11 `qa` · Prueba de B1 de extremo a extremo en el PC de Vidal: subida manual y webhook. Requiere en `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FLOWPILOT_SECRETS_KEY` (32 bytes en base64) y `FLOWPILOT_SERVICE_TOKEN` (mínimo 32 caracteres; `lib/env.ts` valida todas y sin ellas fallan subida y webhook)

## B2
Spec, plan y tareas en `specs/002-orquestacion-n8n/`. Aprobados por Vidal (2026-11-06); T11 en verde el 2026-11-06 (`docs/qa/2026-11-06-t11-b1.md`).

## B3
Spec, plan y tareas en `specs/003-extraccion-ia/`. Cerrado el 2026-11-09 con proveedor simulado (ADR-0009). Evidencias en `docs/qa/2026-11-09-t8-b3.md`.

## B4
Cerrado el 2026-11-09 (ADR-0010). Evidencias en `docs/qa/2026-11-09-t8-b4.md`.

## B5
Spec, plan y tareas en `specs/005-revision-y-salida/`. Aprobados por Vidal (2026-11-09, ADR-0011).

## B6
Se desglosa al cerrar B5.

---
© 2026 VIDAL ECOSYSTEM.
