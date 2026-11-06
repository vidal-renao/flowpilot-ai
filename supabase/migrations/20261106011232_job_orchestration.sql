-- ============================================================
-- FlowPilot AI · 0007 · Orquestación de la cola (bloque B2)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- ADR-0008: 4 intentos (reintentos a 1, 5 y 30 min), reintenta la cola, del fallo
-- solo se guarda un código de una lista fija. Todas las funciones son para `service_role`.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-11-06 01:12 UTC (OK de Vidal).
-- ============================================================

-- ---------- Pasos por intento (idempotencia) ----------
alter table flowpilot.execution_steps add column attempt smallint not null default 0 check (attempt >= 0);
create unique index execution_steps_attempt_step_idx on flowpilot.execution_steps (execution_id, attempt, step);

create index jobs_running_idx on flowpilot.jobs (locked_at) where status = 'running';

-- ---------- Auditoría: nuevo tipo de objetivo ----------
alter table flowpilot.audit_log drop constraint audit_log_target_type_check;
alter table flowpilot.audit_log add constraint audit_log_target_type_check
  check (target_type in ('workspace', 'membership', 'invitation', 'source', 'document', 'execution'));

-- ---------- Fallo de un intento ----------
-- Devuelve 'retry' | 'failed' | 'duplicate' | 'stale'. Es el único sitio con la política de reintentos.
create function flowpilot.fail_attempt(p_execution uuid, p_attempt integer, p_step text, p_error text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_job     flowpilot.jobs%rowtype;
  v_wait    integer;
  v_doc     uuid;
begin
  if p_error is null or p_error not in ('extract_failed', 'validate_failed', 'report_failed', 'lock_timeout') then
    raise exception 'Código de error no válido' using errcode = '22023';
  end if;

  select * into v_job from flowpilot.jobs j where j.execution_id = p_execution for update;
  if not found then
    return 'stale';
  end if;
  if v_job.attempts = p_attempt and v_job.status in ('pending', 'failed') then
    return 'duplicate';
  end if;
  if v_job.attempts <> p_attempt or v_job.status <> 'running' then
    return 'stale';
  end if;

  insert into flowpilot.execution_steps (execution_id, workspace_id, attempt, step, status, error_code)
  values (p_execution, v_job.workspace_id, p_attempt, p_step, 'error', p_error)
  on conflict (execution_id, attempt, step) do nothing;

  select e.document_id into v_doc from flowpilot.executions e where e.id = p_execution;

  v_wait := case p_attempt when 1 then 60 when 2 then 300 when 3 then 1800 end;

  if v_wait is null then
    update flowpilot.jobs
       set status = 'failed', locked_at = null, locked_by = null, updated_at = now()
     where id = v_job.id;
    update flowpilot.executions
       set status = 'fallido', last_error = p_error, finished_at = now()
     where id = p_execution;
    update flowpilot.documents set status = 'fallido', updated_at = now() where id = v_doc;
    perform flowpilot.write_audit(v_job.workspace_id, 'execution.failed', 'execution', p_execution::text,
                                  jsonb_build_object('code', p_error, 'attempt', p_attempt));
    return 'failed';
  end if;

  update flowpilot.jobs
     set status = 'pending', run_after = now() + make_interval(secs => v_wait),
         locked_at = null, locked_by = null, updated_at = now()
   where id = v_job.id;
  update flowpilot.executions set status = 'en_cola', last_error = p_error where id = p_execution;
  update flowpilot.documents set status = 'recibido', updated_at = now() where id = v_doc;
  return 'retry';
end;
$$;

-- ---------- Reclamar ----------
-- Primero recoge bloqueos caducados; después reclama sin que dos workers obtengan el mismo job.
create function flowpilot.claim_jobs(p_worker text, p_limit integer, p_lock_seconds integer)
returns table (job_id bigint, execution_id uuid, attempt smallint)
language plpgsql security definer set search_path = ''
as $$
declare
  v_expired record;
begin
  for v_expired in
    select j.execution_id as id, j.attempts as attempts
      from flowpilot.jobs j
     where j.status = 'running'
       and j.locked_at < now() - make_interval(secs => greatest(p_lock_seconds, 1))
     for update skip locked
  loop
    perform flowpilot.fail_attempt(v_expired.id, v_expired.attempts, 'lock', 'lock_timeout');
  end loop;

  return query
  with picked as (
    select j.id
      from flowpilot.jobs j
     where j.status = 'pending' and j.run_after <= now()
     order by j.run_after
     limit greatest(least(p_limit, 50), 0)
     for update skip locked
  ), claimed as (
    update flowpilot.jobs j
       set status = 'running', attempts = j.attempts + 1, locked_at = now(),
           locked_by = left(p_worker, 80), updated_at = now()
      from picked
     where j.id = picked.id
    returning j.id, j.execution_id, j.attempts
  ), runs as (
    update flowpilot.executions e
       set status = 'en_curso', attempt = c.attempts, started_at = coalesce(e.started_at, now())
      from claimed c
     where e.id = c.execution_id
    returning e.document_id
  ), docs as (
    update flowpilot.documents d
       set status = 'extrayendo', updated_at = now()
      from runs r
     where d.id = r.document_id
    returning d.id
  )
  select c.id, c.execution_id, c.attempts from claimed c, (select count(*) from docs) as applied;
end;
$$;

-- ---------- Liberar (n8n no responde): no consume intento ----------
create function flowpilot.release_job(p_job bigint, p_attempt integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_execution uuid;
begin
  update flowpilot.jobs j
     set status = 'pending', attempts = j.attempts - 1, run_after = now() + interval '60 seconds',
         locked_at = null, locked_by = null, updated_at = now()
   where j.id = p_job and j.status = 'running' and j.attempts = p_attempt
  returning j.execution_id into v_execution;
  if not found then
    return false;
  end if;

  update flowpilot.executions e
     set status = 'en_cola', attempt = p_attempt - 1
   where e.id = v_execution;
  update flowpilot.documents d
     set status = 'recibido', updated_at = now()
   where d.id = (select e.document_id from flowpilot.executions e where e.id = v_execution);
  return true;
end;
$$;

-- ---------- Registrar un paso ----------
-- Devuelve 'recorded' | 'duplicate' | 'stale'.
create function flowpilot.record_step(
  p_execution uuid, p_attempt integer, p_step text, p_status text, p_duration integer, p_error text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_job flowpilot.jobs%rowtype;
begin
  select * into v_job from flowpilot.jobs j where j.execution_id = p_execution for update;
  if not found then
    return 'stale';
  end if;
  if exists (
    select 1 from flowpilot.execution_steps s
     where s.execution_id = p_execution and s.attempt = p_attempt and s.step = p_step
  ) then
    return 'duplicate';
  end if;
  if v_job.status <> 'running' or v_job.attempts <> p_attempt then
    return 'stale';
  end if;

  insert into flowpilot.execution_steps (execution_id, workspace_id, attempt, step, status, duration_ms, error_code)
  values (p_execution, v_job.workspace_id, p_attempt, p_step, p_status, p_duration, p_error);
  return 'recorded';
end;
$$;

-- ---------- Terminar en revisión (ADR-0008 §6) ----------
-- Registra `validate` y cierra en una transacción.
-- Devuelve 'finished' | 'duplicate' | 'stale' | 'missing_extract'.
create function flowpilot.finish_for_review(p_execution uuid, p_attempt integer, p_duration integer)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_job flowpilot.jobs%rowtype;
begin
  select * into v_job from flowpilot.jobs j where j.execution_id = p_execution for update;
  if not found then
    return 'stale';
  end if;
  if v_job.status = 'done' and v_job.attempts = p_attempt then
    return 'duplicate';
  end if;
  if v_job.status <> 'running' or v_job.attempts <> p_attempt then
    return 'stale';
  end if;
  if not exists (
    select 1 from flowpilot.execution_steps s
     where s.execution_id = p_execution and s.attempt = p_attempt and s.step = 'extract' and s.status = 'ok'
  ) then
    return 'missing_extract';
  end if;

  insert into flowpilot.execution_steps (execution_id, workspace_id, attempt, step, status, duration_ms)
  values (p_execution, v_job.workspace_id, p_attempt, 'validate', 'ok', p_duration)
  on conflict (execution_id, attempt, step) do nothing;

  update flowpilot.jobs
     set status = 'done', locked_at = null, locked_by = null, updated_at = now()
   where id = v_job.id;
  update flowpilot.executions
     set status = 'completado', last_error = null, finished_at = now()
   where id = p_execution;
  update flowpilot.documents d
     set status = 'revision', updated_at = now()
   where d.id = (select e.document_id from flowpilot.executions e where e.id = p_execution);
  return 'finished';
end;
$$;

-- ---------- Privilegios ----------
revoke all on function flowpilot.fail_attempt(uuid, integer, text, text)                     from public, anon, authenticated;
revoke all on function flowpilot.claim_jobs(text, integer, integer)                           from public, anon, authenticated;
revoke all on function flowpilot.release_job(bigint, integer)                                from public, anon, authenticated;
revoke all on function flowpilot.record_step(uuid, integer, text, text, integer, text)       from public, anon, authenticated;
revoke all on function flowpilot.finish_for_review(uuid, integer, integer)                   from public, anon, authenticated;
grant execute on function flowpilot.fail_attempt(uuid, integer, text, text)                  to service_role;
grant execute on function flowpilot.claim_jobs(text, integer, integer)                        to service_role;
grant execute on function flowpilot.release_job(bigint, integer)                             to service_role;
grant execute on function flowpilot.record_step(uuid, integer, text, text, integer, text)    to service_role;
grant execute on function flowpilot.finish_for_review(uuid, integer, integer)                to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes):
--   drop function flowpilot.finish_for_review(uuid, integer, integer),
--     flowpilot.record_step(uuid, integer, text, text, integer, text),
--     flowpilot.release_job(bigint, integer), flowpilot.claim_jobs(text, integer, integer),
--     flowpilot.fail_attempt(uuid, integer, text, text);
--   drop index flowpilot.jobs_running_idx, flowpilot.execution_steps_attempt_step_idx;
--   alter table flowpilot.execution_steps drop column attempt;
--   (restaurar el check de audit_log.target_type sin 'execution' si no quedan filas con él)
-- ------------------------------------------------------------
