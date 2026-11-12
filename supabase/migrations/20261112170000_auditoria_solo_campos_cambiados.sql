-- ============================================================
-- FlowPilot AI · 0015 · El registro de auditoría anota solo los campos que cambian
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- Por qué: el formulario de revisión envía los 11 campos y `applyCorrections` los marca todos con
-- confianza 1, así que `document.corrected` registraba los 11 aunque la persona tocara uno
-- (hallazgo del agente E2E). Ahora se compara el `value`, no la confianza.
-- Aditiva (ADR-0012 §2): solo se reemplaza el cuerpo de una función; mismos privilegios.
-- ============================================================

create or replace function flowpilot.review_document(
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
     where case when jsonb_typeof(p_reviewed -> k) = 'object' and (p_reviewed -> k) ? 'value'
                then p_reviewed -> k -> 'value' is distinct from v_base -> k -> 'value'
                else p_reviewed -> k is distinct from v_base -> k
           end;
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

-- ------------------------------------------------------------
-- Rollback (manual): volver a crear `review_document` con el cuerpo de 20261109181228
-- (la auditoría volvería a registrar todos los campos).
-- ------------------------------------------------------------
