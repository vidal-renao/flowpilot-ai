-- ============================================================
-- FlowPilot AI · 0013 · El proveedor `local` entra en ai_calls (ADR-0012, decisión 1)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- Aditiva: el check pasa a admitir un valor más. No borra ni modifica ninguna fila,
-- y todo lo que era válido antes lo sigue siendo (autorización permanente de Vidal, ADR-0012 §2).
-- ============================================================

alter table flowpilot.ai_calls drop constraint ai_calls_provider_check;
alter table flowpilot.ai_calls add constraint ai_calls_provider_check
  check (provider in ('simulated', 'local', 'openai', 'anthropic'));

-- ------------------------------------------------------------
-- Rollback (solo si no quedan filas con 'local'):
--   alter table flowpilot.ai_calls drop constraint ai_calls_provider_check;
--   alter table flowpilot.ai_calls add constraint ai_calls_provider_check
--     check (provider in ('simulated', 'openai', 'anthropic'));
-- ------------------------------------------------------------
