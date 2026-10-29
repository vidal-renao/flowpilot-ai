-- ============================================================
-- FlowPilot AI · 0001 · Schema base
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (eu-central-2, Zúrich) — COMPARTIDO.
-- Solo crea el schema `flowpilot` y fija privilegios.
-- No toca `public`, ni otros schemas, ni `auth.users`.
-- Sin tablas todavía: llegan en 0002 con RLS activada y forzada.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-10-29 23:32 UTC (OK de Vidal).
-- ============================================================

create schema if not exists flowpilot;

comment on schema flowpilot is 'FlowPilot AI (VIDAL ECOSYSTEM). RLS forzada en todas las tablas.';

-- Nadie por defecto
revoke all on schema flowpilot from public;
revoke all on schema flowpilot from anon;

-- Usuarios autenticados (acceso real decidido por RLS) y servidor
grant usage on schema flowpilot to authenticated, service_role;

-- Privilegios por defecto para objetos que cree `postgres` en este schema:
-- anon nunca; authenticated lo justo (RLS decide filas); service_role completo.
alter default privileges for role postgres in schema flowpilot
  revoke all on tables from public, anon;
alter default privileges for role postgres in schema flowpilot
  grant select, insert, update, delete on tables to authenticated;
alter default privileges for role postgres in schema flowpilot
  grant all on tables to service_role;

alter default privileges for role postgres in schema flowpilot
  revoke all on sequences from public, anon;
alter default privileges for role postgres in schema flowpilot
  grant usage, select on sequences to authenticated, service_role;

alter default privileges for role postgres in schema flowpilot
  revoke execute on functions from public, anon;
alter default privileges for role postgres in schema flowpilot
  grant execute on functions to authenticated, service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; solo si el schema está vacío):
--   drop schema flowpilot;   -- sin CASCADE a propósito
-- ------------------------------------------------------------
