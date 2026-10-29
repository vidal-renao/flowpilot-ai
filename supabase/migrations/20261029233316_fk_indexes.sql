-- ============================================================
-- FlowPilot AI · 0003 · Índices para claves foráneas de workspaces
-- © 2026 VIDAL ECOSYSTEM
-- Respuesta al Performance Advisor (unindexed_foreign_keys) tras 0002.
-- Solo schema `flowpilot`.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-10-29 23:33 UTC.
-- ============================================================

create index workspaces_created_by_idx on flowpilot.workspaces (created_by);
create index workspaces_ai_external_consent_by_idx on flowpilot.workspaces (ai_external_consent_by)
  where ai_external_consent_by is not null;

-- Rollback:
--   drop index flowpilot.workspaces_created_by_idx, flowpilot.workspaces_ai_external_consent_by_idx;
