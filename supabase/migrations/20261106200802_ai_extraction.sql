-- ============================================================
-- FlowPilot AI · 0008 · Extracción con IA (bloque B3)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- ADR-0009: borrador de extracción y registro de llamadas a la IA sin texto del documento.
-- Funciones solo para `service_role`.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-11-06 20:08 UTC (OK de Vidal).
-- ============================================================

-- ---------- Llamadas a la IA (constitución §5.4: sin contenido) ----------
create table flowpilot.ai_calls (
  id             bigint generated always as identity primary key,
  workspace_id   uuid not null references flowpilot.workspaces (id) on delete cascade,
  execution_id   uuid not null references flowpilot.executions (id) on delete cascade,
  attempt        smallint not null check (attempt >= 1),
  provider       text not null check (provider in ('simulated', 'openai', 'anthropic')),
  model          text not null check (model ~ '^[\w.:-]{1,80}$'),
  input_tokens   integer not null default 0 check (input_tokens >= 0),
  output_tokens  integer not null default 0 check (output_tokens >= 0),
  cost_usd       numeric(10,6) not null default 0 check (cost_usd >= 0),
  duration_ms    integer not null default 0 check (duration_ms >= 0),
  status         text not null check (status in ('ok', 'invalid_output', 'provider_error', 'blocked_no_consent')),
  error_code     text check (error_code ~ '^[a-z_]{1,40}$'),
  created_at     timestamptz not null default now()
);
create index ai_calls_workspace_created_idx on flowpilot.ai_calls (workspace_id, created_at desc);
create index ai_calls_execution_idx on flowpilot.ai_calls (execution_id);

alter table flowpilot.ai_calls enable row level security;
alter table flowpilot.ai_calls force  row level security;

create policy ai_calls_select on flowpilot.ai_calls for select to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

revoke all on flowpilot.ai_calls from anon, public, authenticated;
grant select on flowpilot.ai_calls to authenticated;

-- ---------- Registrar una llamada: el espacio sale de la ejecución ----------
create function flowpilot.record_ai_call(
  p_execution uuid, p_attempt integer, p_provider text, p_model text,
  p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_duration integer,
  p_status text, p_error text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  select e.workspace_id into v_workspace from flowpilot.executions e where e.id = p_execution;
  if not found then
    return false;
  end if;
  insert into flowpilot.ai_calls (workspace_id, execution_id, attempt, provider, model, input_tokens,
                                  output_tokens, cost_usd, duration_ms, status, error_code)
  values (v_workspace, p_execution, p_attempt, p_provider, p_model, p_input_tokens,
          p_output_tokens, p_cost_usd, p_duration, p_status, p_error);
  return true;
end;
$$;

-- ---------- Guardar el borrador con el paso extract ----------
-- Devuelve 'recorded' | 'duplicate' | 'stale'. El borrador no es dato final (constitución §4.1).
create function flowpilot.save_extraction(
  p_execution uuid, p_attempt integer, p_kind flowpilot.document_kind, p_extracted jsonb, p_confidence numeric
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_job flowpilot.jobs%rowtype;
begin
  if p_extracted is null or jsonb_typeof(p_extracted) <> 'object' or p_confidence is null or p_confidence not between 0 and 1 then
    raise exception 'Borrador o confianza no válidos' using errcode = '22023';
  end if;

  select * into v_job from flowpilot.jobs j where j.execution_id = p_execution for update;
  if not found then
    return 'stale';
  end if;
  if exists (
    select 1 from flowpilot.execution_steps s
     where s.execution_id = p_execution and s.attempt = p_attempt and s.step = 'extract'
  ) then
    return 'duplicate';
  end if;
  if v_job.status <> 'running' or v_job.attempts <> p_attempt then
    return 'stale';
  end if;

  update flowpilot.documents d
     set extracted = p_extracted, confidence = p_confidence, kind = p_kind, updated_at = now()
   where d.id = (select e.document_id from flowpilot.executions e where e.id = p_execution);

  insert into flowpilot.execution_steps (execution_id, workspace_id, attempt, step, status)
  values (p_execution, v_job.workspace_id, p_attempt, 'extract', 'ok');
  return 'recorded';
end;
$$;

-- ---------- Privilegios ----------
revoke all on function flowpilot.record_ai_call(uuid, integer, text, text, integer, integer, numeric, integer, text, text)
  from public, anon, authenticated;
revoke all on function flowpilot.save_extraction(uuid, integer, flowpilot.document_kind, jsonb, numeric)
  from public, anon, authenticated;
grant execute on function flowpilot.record_ai_call(uuid, integer, text, text, integer, integer, numeric, integer, text, text)
  to service_role;
grant execute on function flowpilot.save_extraction(uuid, integer, flowpilot.document_kind, jsonb, numeric)
  to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra el registro de llamadas):
--   drop function flowpilot.save_extraction(uuid, integer, flowpilot.document_kind, jsonb, numeric),
--     flowpilot.record_ai_call(uuid, integer, text, text, integer, integer, numeric, integer, text, text);
--   drop table flowpilot.ai_calls;
--   Los borradores ya guardados en documents.extracted no se tocan.
-- ------------------------------------------------------------
