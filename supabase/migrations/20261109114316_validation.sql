-- ============================================================
-- FlowPilot AI · 0009 · Validación suiza (bloque B4)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- ADR-0010: resultado en documents.validation (códigos, nunca valores); duplicados y cambio
-- de IBAN solo dentro del espacio. Funciones de servidor solo para `service_role`.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-11-09 11:43 UTC (OK de Vidal).
-- ============================================================

alter table flowpilot.documents add column validation jsonb
  check (validation is null or jsonb_typeof(validation) = 'object');

-- ---------- Claves normalizadas (inmutables: sirven para índices) ----------
-- Proveedor: dígitos del número CHE; si no hay, nombre en minúsculas sin espacios repetidos.
create function flowpilot.supplier_key(p_extracted jsonb)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when nullif(regexp_replace(coalesce(p_extracted #>> '{supplier_vat_id,value}', ''), '\D', '', 'g'), '') is not null
      then 'uid:' || regexp_replace(p_extracted #>> '{supplier_vat_id,value}', '\D', '', 'g')
    when nullif(btrim(coalesce(p_extracted #>> '{supplier_name,value}', '')), '') is not null
      then 'name:' || lower(regexp_replace(btrim(p_extracted #>> '{supplier_name,value}'), '\s+', ' ', 'g'))
  end;
$$;

-- Duplicado: proveedor + número de factura sin espacios ni guiones, en mayúsculas.
create function flowpilot.duplicate_key(p_extracted jsonb)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when nullif(btrim(coalesce(p_extracted #>> '{invoice_number,value}', '')), '') is null then null
    else flowpilot.supplier_key(p_extracted) || '|' ||
         upper(regexp_replace(p_extracted #>> '{invoice_number,value}', '[\s-]', '', 'g'))
  end;
$$;

create index documents_duplicate_key_idx on flowpilot.documents (workspace_id, (flowpilot.duplicate_key(extracted)))
  where extracted is not null;

-- ---------- Contexto de validación: solo el mismo espacio, nunca el propio documento ----------
create function flowpilot.validation_context(p_execution uuid)
returns table (duplicate boolean, iban_changed boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_doc flowpilot.documents%rowtype;
  v_key text;
  v_supplier text;
  v_iban text;
  v_previous text;
begin
  select d.* into v_doc
    from flowpilot.documents d join flowpilot.executions e on e.document_id = d.id
   where e.id = p_execution;
  if not found then
    return;
  end if;

  v_key := flowpilot.duplicate_key(v_doc.extracted);
  v_supplier := flowpilot.supplier_key(v_doc.extracted);
  v_iban := upper(regexp_replace(coalesce(v_doc.extracted #>> '{iban,value}', ''), '\s', '', 'g'));

  duplicate := exists (
    select 1 from flowpilot.documents o
     where o.workspace_id = v_doc.workspace_id and o.id <> v_doc.id
       and (o.sha256 = v_doc.sha256
            or (v_key is not null and o.extracted is not null and flowpilot.duplicate_key(o.extracted) = v_key))
  );

  iban_changed := false;
  if v_iban <> '' and v_supplier is not null then
    select upper(regexp_replace(o.extracted #>> '{iban,value}', '\s', '', 'g')) into v_previous
      from flowpilot.documents o
     where o.workspace_id = v_doc.workspace_id and o.id <> v_doc.id
       and o.status <> 'rechazado' and o.created_at <= v_doc.created_at
       and o.extracted is not null and flowpilot.supplier_key(o.extracted) = v_supplier
       and nullif(o.extracted #>> '{iban,value}', '') is not null
     order by o.created_at desc
     limit 1;
    iban_changed := v_previous is not null and v_previous <> v_iban;
  end if;

  return next;
end;
$$;

-- ---------- Guardar el resultado y cerrar en revisión ----------
-- Devuelve 'finished' | 'duplicate' | 'stale' | 'missing_extract'.
create function flowpilot.save_validation(p_execution uuid, p_attempt integer, p_validation jsonb, p_duration integer)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_job flowpilot.jobs%rowtype;
begin
  if p_validation is null or jsonb_typeof(p_validation) <> 'object' then
    raise exception 'Resultado de validación no válido' using errcode = '22023';
  end if;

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

  update flowpilot.documents d
     set validation = p_validation, updated_at = now()
   where d.id = (select e.document_id from flowpilot.executions e where e.id = p_execution);

  return flowpilot.finish_for_review(p_execution, p_attempt, p_duration);
end;
$$;

-- ---------- Privilegios ----------
revoke all on function flowpilot.validation_context(uuid)                    from public, anon, authenticated;
revoke all on function flowpilot.save_validation(uuid, integer, jsonb, integer) from public, anon, authenticated;
revoke all on function flowpilot.supplier_key(jsonb)                         from public, anon;
revoke all on function flowpilot.duplicate_key(jsonb)                        from public, anon;
grant execute on function flowpilot.validation_context(uuid)                    to service_role;
grant execute on function flowpilot.save_validation(uuid, integer, jsonb, integer) to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra los resultados guardados):
--   drop function flowpilot.save_validation(uuid, integer, jsonb, integer), flowpilot.validation_context(uuid);
--   drop index flowpilot.documents_duplicate_key_idx;
--   drop function flowpilot.duplicate_key(jsonb), flowpilot.supplier_key(jsonb);
--   alter table flowpilot.documents drop column validation;
-- ------------------------------------------------------------
