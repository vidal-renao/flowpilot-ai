-- ============================================================
-- FlowPilot AI · Último IBAN por proveedor, para que sobreviva a la purga (M-2)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
--
-- Por qué: la auditoría del MVP (2026-11-12, hallazgo M-2) encontró que tras la purga de 90 días
-- (ADR-0005), `validation_context` deja de ver el IBAN de un documento anterior porque
-- `documents.extracted`/`.reviewed` se vacían (`20261112120000_retention_purge.sql:144-151`). Un
-- proveedor al que se le factura menos de una vez cada 90 días nunca dispara la alarma antifraude
-- `iban_changed`, que en una PYME suiza es la mayoría de los proveedores.
--
-- Decisión de Vidal (2026-11-20, vía AskUserQuestion): guardar el último IBAN por proveedor y
-- espacio en una tabla aparte que sobreviva a la purga. Dato mínimo (ADR-0005, constitución §5.1):
-- solo la clave normalizada del proveedor (nunca el nombre en claro ni el documento), el IBAN y la
-- fecha. Sin importes. Se actualiza solo al **aprobar** un documento (nunca con un borrador sin
-- revisar): la tabla solo recuerda datos en los que ya se confió.
--
-- Aditiva (ADR-0012 §2): tabla nueva y una función reemplazada (`validation_context`, el mismo
-- patrón que la migración 20261112160000 para A-1/M-1). No se borra ni se toca ningún objeto.
-- ============================================================

create table flowpilot.supplier_last_iban (
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  supplier_key  text not null check (char_length(supplier_key) between 1 and 200),
  iban          text not null check (iban ~ '^[A-Z0-9]{5,34}$'),
  seen_at       timestamptz not null,
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, supplier_key)
);

comment on table flowpilot.supplier_last_iban is
  'M-2: último IBAN de confianza por proveedor (solo documentos aprobados), para que la alarma '
  'iban_changed siga viendo el cambio de banco tras la purga de 90 días. Sin importes ni documento.';

alter table flowpilot.supplier_last_iban enable row level security;
alter table flowpilot.supplier_last_iban force  row level security;

-- Sin políticas ni privilegios: solo lo usan `review_document` y `validation_context`, ambas
-- SECURITY DEFINER de `postgres` (que es propietaria de esta tabla y no necesita que se le
-- conceda nada). Nadie lee ni escribe esta tabla directamente desde la API.
revoke all on flowpilot.supplier_last_iban from public, anon, authenticated;

-- ---------- Recordar el último IBAN de confianza (solo tras aprobar) ----------
-- No retrocede: si llega un `seen_at` más antiguo que el que ya hay, se ignora.
create function flowpilot.remember_supplier_iban(
  p_workspace uuid, p_supplier_key text, p_iban text, p_seen_at timestamptz
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into flowpilot.supplier_last_iban (workspace_id, supplier_key, iban, seen_at, updated_at)
  values (p_workspace, p_supplier_key, p_iban, p_seen_at, now())
  on conflict (workspace_id, supplier_key) do update
     set iban = excluded.iban, seen_at = excluded.seen_at, updated_at = now()
   where excluded.seen_at >= flowpilot.supplier_last_iban.seen_at;
end;
$$;

revoke all on function flowpilot.remember_supplier_iban(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function flowpilot.remember_supplier_iban(uuid, text, text, timestamptz) to service_role;

-- ---------- review_document: recordar el IBAN al aprobar ----------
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
                               jsonb_build_object('confirmed', to_jsonb(v_confirmed)));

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

-- ---------- validation_context: recurrir a la tabla cuando el documento anterior se purgó ----------
create or replace function flowpilot.validation_context(p_execution uuid)
returns table (duplicate boolean, iban_changed boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_doc      flowpilot.documents%rowtype;
  v_vigente  jsonb;
  v_key      text;
  v_supplier text;
  v_iban     text;
  v_previous text;
begin
  select d.* into v_doc
    from flowpilot.documents d join flowpilot.executions e on e.document_id = d.id
   where e.id = p_execution;
  if not found then
    return;
  end if;

  -- Datos vigentes: la corrección humana manda sobre el borrador (ADR-0011).
  v_vigente := coalesce(v_doc.reviewed, v_doc.extracted);
  v_key := flowpilot.duplicate_key(v_vigente);
  v_supplier := flowpilot.supplier_key(v_vigente);
  v_iban := upper(regexp_replace(coalesce(v_vigente #>> '{iban,value}', ''), '\s', '', 'g'));

  duplicate := exists (
    select 1 from flowpilot.documents o
     where o.workspace_id = v_doc.workspace_id and o.id <> v_doc.id
       and (o.sha256 = v_doc.sha256
            or (v_key is not null
                and coalesce(o.reviewed, o.extracted) is not null
                and flowpilot.duplicate_key(coalesce(o.reviewed, o.extracted)) = v_key))
  );

  iban_changed := false;
  if v_iban <> '' and v_supplier is not null then
    select upper(regexp_replace(coalesce(o.reviewed, o.extracted) #>> '{iban,value}', '\s', '', 'g'))
      into v_previous
      from flowpilot.documents o
     where o.workspace_id = v_doc.workspace_id and o.id <> v_doc.id
       and o.status <> 'rechazado' and o.created_at <= v_doc.created_at
       and coalesce(o.reviewed, o.extracted) is not null
       and flowpilot.supplier_key(coalesce(o.reviewed, o.extracted)) = v_supplier
       and nullif(coalesce(o.reviewed, o.extracted) #>> '{iban,value}', '') is not null
     order by o.created_at desc
     limit 1;

    if v_previous is null then
      -- M-2: el documento anterior puede haberse purgado (ADR-0005); se recurre al último
      -- IBAN de confianza conservado para este proveedor (solo lo que se aprobó alguna vez).
      select upper(regexp_replace(s.iban, '\s', '', 'g')) into v_previous
        from flowpilot.supplier_last_iban s
       where s.workspace_id = v_doc.workspace_id and s.supplier_key = v_supplier
         and s.seen_at <= v_doc.created_at;
    end if;

    iban_changed := v_previous is not null and v_previous <> v_iban;
  end if;

  return next;
end;
$$;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes):
--   recrear `review_document` y `validation_context` con el cuerpo de 20261112160000_duplicados_sobre_datos_vigentes.sql;
--   drop function flowpilot.remember_supplier_iban(uuid, text, text, timestamptz);
--   drop table flowpilot.supplier_last_iban;
-- ------------------------------------------------------------
