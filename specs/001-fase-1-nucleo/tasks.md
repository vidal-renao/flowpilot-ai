# Tareas · Spec 001

Estado: `[ ]` pendiente · `[~]` en curso · `[x]` hecho. Un agente por tarea.

## B1 · Entrada de documentos
- [ ] T1 `db` · Migración 0006 (tablas, RLS, funciones) + tests RLS
- [ ] T2 `api` · `lib/crypto/secrets.ts` (AES-256-GCM) + tests
- [ ] T3 `api` · `lib/webhook/verify.ts` (HMAC, ventana, PDF) + tests
- [ ] T4 `api` · `lib/supabase/admin.ts` (service_role, server-only) y bucket `flowpilot-documents`
- [ ] T5 `api` · `POST /api/webhooks/[sourceId]` (ingesta común con T6)
- [ ] T6 `api` · Subida manual (Server Action)
- [ ] T7 `ui` · «Entradas» en `/panel/[id]` (crear, rotar, desactivar webhook)
- [ ] T8 `ui` · `/panel/[id]/documentos` con enlace firmado
- [ ] T9 `qa` · Script `scripts/send-webhook.mjs` para firmar y enviar un PDF de prueba
- [ ] T10 `db` · Aplicar 0006 en Zúrich (OK de Vidal)

## B2–B6
Se desglosan al cerrar B1.

---
© 2026 VIDAL ECOSYSTEM.
