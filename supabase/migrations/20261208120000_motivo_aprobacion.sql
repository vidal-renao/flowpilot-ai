-- ============================================================
-- FlowPilot AI · El motivo de aprobar con errores queda en el registro
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- Por qué: `review_document` exigía un motivo y no lo guardaba (contra ADR-0011).
-- El motivo pasa a ser un código de una lista fija: `audit_log` no tiene plazo y no
-- admite texto libre ni valores (ADR-0013). Decisión de Vidal, 2026-12-08.
-- Aditiva: solo se reemplaza el cuerpo de una función; mismos privilegios.
-- ORDEN: aplicar DESPUÉS de desplegar la aplicación que envía los códigos.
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
  v_final     jsonb;
  v_key       text;
  v_iban      text;
  v_fields    text[];
  v_fails     text[];
  v_confirmed text[] := coalesce(p_confirmed, '{}');
begin
  if p_validation is null or jsonb_typeof(p_validation) <> 'object'
     or (p_reviewed is not null and jsonb_typeof(p_reviewed) <> 'object') then
    raise exception 'Datos de revisión no válidos' using errcode = '22023';
  end if;
  if cardinality(v_confirmed) > 0 and coalesce(p_reason, '') not in (
       'cambio_cuenta_confirmado', 'diferencia_aceptada', 'no_es_duplicado', 'documento_comprobado', 'otro') then
    raise exception 'Confirmar un error exige un motivo de la lista' using errcode = '22023';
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

  -- Compara solo `value` cuando el campo tiene esa forma (migración 0015): el formulario de
  -- revisión manda los 11 campos con confianza 1, así que comparar el objeto entero marcaría
  -- como «corregidos» campos que la persona solo confirmó sin tocar su valor.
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
                               jsonb_build_object('confirmed', to_jsonb(v_confirmed))
                               || case when cardinality(v_confirmed) > 0
                                       then jsonb_build_object('reason', p_reason) else '{}'::jsonb end);

    -- M-2: solo al aprobar, y con los datos ya corregidos por la persona si los hay.
    v_final := coalesce(p_reviewed, v_doc.reviewed, v_doc.extracted);
    v_key := flowpilot.supplier_key(v_final);
    v_iban := nullif(btrim(coalesce(v_final #>> '{iban,value}', '')), '');
    if v_key is not null and v_iban is not null then
      perform flowpilot.remember_supplier_iban(
        v_doc.workspace_id, v_key, upper(regexp_replace(v_iban, '\s', '', 'g')), now()
      );
    end if;

    return 'approved';
  end if;
  return 'saved';
end;
$$;

-- ------------------------------------------------------------
-- Rollback (manual): volver a crear `review_document` con el cuerpo de
-- 20261120190000_supplier_last_iban.sql (el motivo dejaría de guardarse).
-- ------------------------------------------------------------
