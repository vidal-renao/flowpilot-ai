-- ============================================================
-- FlowPilot AI · 0014 · Duplicados y cambio de IBAN sobre los datos vigentes
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
--
-- Por qué: la auditoría independiente del 2026-11-12 (`docs/qa/2026-11-12-auditoria-mvp.md`,
-- hallazgo A-1) encontró que `validation_context` miraba solo `documents.extracted` y nunca
-- `documents.reviewed`. Como el proveedor local deja casi siempre `supplier_name` por debajo del
-- umbral, corregir a mano es el camino normal de todos los documentos, no la excepción: en
-- cuanto alguien arreglaba el número de factura, el reenvío del mismo documento dejaba de
-- detectarse como duplicado. Era precisamente el caso que la decisión D2 de la spec 004 existe
-- para cubrir. El mismo defecto hacía saltar `iban_changed` en falso tras una corrección (M-1).
--
-- Qué cambia: se comparan los **datos vigentes**, `coalesce(reviewed, extracted)`, igual que
-- hace la interfaz con `effectiveInvoice`.
--
-- Aditiva (ADR-0012 §2): se añade un índice y se reemplaza el cuerpo de una función.
-- No se borra ningún objeto ni ninguna fila. El índice antiguo se queda: retirarlo exige el OK
-- expreso de Vidal (constitución §3.5) y no estorba.
-- ============================================================

-- Índice sobre los datos vigentes, para que la búsqueda de duplicados siga siendo barata.
create index documents_duplicate_key_vigente_idx
  on flowpilot.documents (workspace_id, (flowpilot.duplicate_key(coalesce(reviewed, extracted))))
  where coalesce(reviewed, extracted) is not null;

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
    iban_changed := v_previous is not null and v_previous <> v_iban;
  end if;

  return next;
end;
$$;

-- ------------------------------------------------------------
-- Rollback (manual):
--   drop index flowpilot.documents_duplicate_key_vigente_idx;
--   y volver a crear `validation_context` con el cuerpo de la migración 20261109114316,
--   asumiendo que se vuelve a perder la detección de duplicados tras una corrección.
-- ------------------------------------------------------------
