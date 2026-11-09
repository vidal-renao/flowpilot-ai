-- ============================================================
-- FlowPilot AI · 0010 · Revisión humana, reintento y exportación (bloque B5)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- ADR-0011. Las funciones reciben el usuario ya autenticado por la app (`p_actor`) y
-- comprueban su rol en el espacio. Solo `service_role`: así las reglas recalculadas
-- en el servidor no se pueden falsear desde el navegador.
-- Estado: aplicada en Zúrich el 2026-11-09 con OK de Vidal (versión 20261109181228).
-- ============================================================

alter table flowpilot.documents
  add column reviewed       jsonb check (reviewed is null or jsonb_typeof(reviewed) = 'object'),
  add column reviewed_by    uuid references auth.users (id) on delete set null,
  add column reviewed_at    timestamptz,
  add column review_version integer not null default 0 check (review_version >= 0),
  add column exported_at    timestamptz;

create index documents_reviewed_by_idx on flowpilot.documents (reviewed_by) where reviewed_by is not null;
create index documents_workspace_approved_idx on flowpilot.documents (workspace_id, exported_at) where status = 'aprobado';

alter table flowpilot.audit_log drop constraint audit_log_target_type_check;
alter table flowpilot.audit_log add constraint audit_log_target_type_check
  check (target_type in ('workspace', 'membership', 'invitation', 'source', 'document', 'execution', 'export'));

-- ---------- Rol del usuario en el espacio (null si no es miembro) ----------
create function flowpilot.actor_role(p_actor uuid, p_workspace uuid)
returns flowpilot.member_role
language sql stable security definer set search_path = ''
as $$
  select m.role from flowpilot.memberships m where m.workspace_id = p_workspace and m.user_id = p_actor;
$$;

create function flowpilot.audit_as(
  p_actor uuid, p_workspace uuid, p_action text, p_target_type text, p_target_id text, p_details jsonb
) returns void
language sql security definer set search_path = ''
as $$
  insert into flowpilot.audit_log (workspace_id, actor_id, action, target_type, target_id, details)
  values (p_workspace, p_actor, p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb));
$$;

-- ---------- Corregir y aprobar ----------
-- Devuelve 'saved' | 'approved' | 'conflict' | 'unconfirmed_errors' | 'not_found'.
create function flowpilot.review_document(
  p_actor uuid, p_document uuid, p_version integer, p_reviewed jsonb, p_validation jsonb,
  p_confirmed text[], p_reason text, p_approve boolean
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_doc       flowpilot.documents%rowtype;
  v_base      jsonb;
  v_fields    text[];
  v_fails     text[];
  v_confirmed text[] := coalesce(p_confirmed, '{}');
begin
  if p_validation is null or jsonb_typeof(p_validation) <> 'object'
     or (p_reviewed is not null and jsonb_typeof(p_reviewed) <> 'object') then
    raise exception 'Datos de revisión no válidos' using errcode = '22023';
  end if;
  if cardinality(v_confirmed) > 0 and char_length(btrim(coalesce(p_reason, ''))) not between 3 and 200 then
    raise exception 'Confirmar un error exige un motivo' using errcode = '22023';
  end if;

  select * into v_doc from flowpilot.documents d where d.id = p_document for update;
  if not found then
    return 'not_found';
  end if;
  if flowpilot.actor_role(p_actor, v_doc.workspace_id) is null then
    raise exception 'Sin permiso para revisar' using errcode = '42501';
  end if;
  if v_doc.status <> 'revision' or v_doc.review_version <> p_version then
    return 'conflict';
  end if;

  if p_approve then
    select coalesce(array_agg(r ->> 'code'), '{}') into v_fails
      from jsonb_array_elements(coalesce(p_validation -> 'rules', '[]'::jsonb)) r
     where r ->> 'status' = 'fail';
    if exists (select 1 from unnest(v_fails) f where f <> all (v_confirmed)) then
      return 'unconfirmed_errors';
    end if;
  end if;

  v_base := coalesce(v_doc.reviewed, v_doc.extracted, '{}'::jsonb);
  if p_reviewed is not null then
    select coalesce(array_agg(k order by k), '{}') into v_fields
      from jsonb_object_keys(p_reviewed) k
     where p_reviewed -> k is distinct from v_base -> k;
  else
    v_fields := '{}';
  end if;

  update flowpilot.documents d
     set reviewed = coalesce(p_reviewed, d.reviewed),
         validation = p_validation,
         review_version = d.review_version + 1,
         reviewed_by = p_actor,
         reviewed_at = now(),
         status = case when p_approve then 'aprobado'::flowpilot.document_status else d.status end,
         updated_at = now()
   where d.id = p_document;

  if cardinality(v_fields) > 0 then
    perform flowpilot.audit_as(p_actor, v_doc.workspace_id, 'document.corrected', 'document', p_document::text,
                               jsonb_build_object('fields', to_jsonb(v_fields)));
  end if;
  if p_approve then
    perform flowpilot.audit_as(p_actor, v_doc.workspace_id, 'document.approved', 'document', p_document::text,
                               jsonb_build_object('confirmed', to_jsonb(v_confirmed)));
    return 'approved';
  end if;
  return 'saved';
end;
$$;

-- ---------- Rechazar ----------
create function flowpilot.reject_document(p_actor uuid, p_document uuid, p_version integer, p_reason text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_doc flowpilot.documents%rowtype;
begin
  if p_reason is null or p_reason not in ('duplicado', 'datos_incorrectos', 'no_es_factura', 'fraude_sospechado', 'otro') then
    raise exception 'Motivo de rechazo no válido' using errcode = '22023';
  end if;
  select * into v_doc from flowpilot.documents d where d.id = p_document for update;
  if not found then
    return 'not_found';
  end if;
  if flowpilot.actor_role(p_actor, v_doc.workspace_id) is null then
    raise exception 'Sin permiso para rechazar' using errcode = '42501';
  end if;
  if v_doc.status <> 'revision' or v_doc.review_version <> p_version then
    return 'conflict';
  end if;

  update flowpilot.documents d
     set status = 'rechazado', review_version = d.review_version + 1,
         reviewed_by = p_actor, reviewed_at = now(), updated_at = now()
   where d.id = p_document;
  perform flowpilot.audit_as(p_actor, v_doc.workspace_id, 'document.rejected', 'document', p_document::text,
                             jsonb_build_object('reason', p_reason));
  return 'rejected';
end;
$$;

-- ---------- Reintentar: ejecución nueva; la fallida se conserva como historial ----------
-- Devuelve el id de la ejecución nueva, 'conflict' o 'not_found'.
create function flowpilot.retry_execution(p_actor uuid, p_execution uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_execution flowpilot.executions%rowtype;
  v_new       uuid;
begin
  select * into v_execution from flowpilot.executions e where e.id = p_execution for update;
  if not found then
    return 'not_found';
  end if;
  if flowpilot.actor_role(p_actor, v_execution.workspace_id) is distinct from 'owner' then
    raise exception 'Solo el propietario reintenta' using errcode = '42501';
  end if;
  if v_execution.status <> 'fallido' then
    return 'conflict';
  end if;

  insert into flowpilot.executions (workspace_id, document_id)
  values (v_execution.workspace_id, v_execution.document_id)
  returning id into v_new;
  insert into flowpilot.jobs (execution_id, workspace_id) values (v_new, v_execution.workspace_id);
  update flowpilot.documents set status = 'recibido', updated_at = now() where id = v_execution.document_id;

  perform flowpilot.audit_as(p_actor, v_execution.workspace_id, 'execution.retried', 'execution', p_execution::text,
                             jsonb_build_object('new_execution', v_new));
  return v_new::text;
end;
$$;

-- ---------- Marcar exportados ----------
create function flowpilot.mark_exported(p_actor uuid, p_workspace uuid, p_documents uuid[])
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  if coalesce(flowpilot.actor_role(p_actor, p_workspace)::text, '') not in ('owner', 'editor') then
    raise exception 'Sin permiso para exportar' using errcode = '42501';
  end if;

  update flowpilot.documents d
     set exported_at = now(), updated_at = now()
   where d.workspace_id = p_workspace and d.id = any (coalesce(p_documents, '{}'))
     and d.status = 'aprobado' and d.exported_at is null;
  get diagnostics v_count = row_count;

  if v_count > 0 then
    perform flowpilot.audit_as(p_actor, p_workspace, 'export.created', 'export', p_workspace::text,
                               jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;

-- ---------- Privilegios ----------
revoke all on function flowpilot.actor_role(uuid, uuid)                                                 from public, anon, authenticated;
revoke all on function flowpilot.audit_as(uuid, uuid, text, text, text, jsonb)                          from public, anon, authenticated, service_role;
revoke all on function flowpilot.review_document(uuid, uuid, integer, jsonb, jsonb, text[], text, boolean) from public, anon, authenticated;
revoke all on function flowpilot.reject_document(uuid, uuid, integer, text)                             from public, anon, authenticated;
revoke all on function flowpilot.retry_execution(uuid, uuid)                                             from public, anon, authenticated;
revoke all on function flowpilot.mark_exported(uuid, uuid, uuid[])                                       from public, anon, authenticated;
grant execute on function flowpilot.review_document(uuid, uuid, integer, jsonb, jsonb, text[], text, boolean) to service_role;
grant execute on function flowpilot.reject_document(uuid, uuid, integer, text)                             to service_role;
grant execute on function flowpilot.retry_execution(uuid, uuid)                                             to service_role;
grant execute on function flowpilot.mark_exported(uuid, uuid, uuid[])                                       to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra correcciones y marcas de exportación):
--   drop function flowpilot.mark_exported(uuid, uuid, uuid[]), flowpilot.retry_execution(uuid, uuid),
--     flowpilot.reject_document(uuid, uuid, integer, text),
--     flowpilot.review_document(uuid, uuid, integer, jsonb, jsonb, text[], text, boolean),
--     flowpilot.audit_as(uuid, uuid, text, text, text, jsonb), flowpilot.actor_role(uuid, uuid);
--   drop index flowpilot.documents_workspace_approved_idx, flowpilot.documents_reviewed_by_idx;
--   alter table flowpilot.documents drop column exported_at, drop column review_version,
--     drop column reviewed_at, drop column reviewed_by, drop column reviewed;
--   (restaurar el check de audit_log.target_type sin 'export' si no quedan filas con él)
-- ------------------------------------------------------------
