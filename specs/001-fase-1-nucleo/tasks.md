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
- [ ] T11 `qa` · Prueba de B1 de extremo a extremo en el PC de Vidal: subida manual y webhook

## B2–B6
Se desglosan al cerrar B1.

---
© 2026 VIDAL ECOSYSTEM.
