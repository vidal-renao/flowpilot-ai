-- ============================================================
-- FlowPilot AI · Spec 006 · Diagnóstico técnico de la extracción
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- Decisión de Vidal (2026-11-20, spec 006): columna nueva en `documents` para distinguir un
-- documento sin capa de texto (`no_text_layer`) de un fallo técnico real. Un fallo real ya no se
-- guarda en `documents`: el proveedor `local` deja propagar la excepción y `save_extraction` no
-- se llega a invocar para ese intento (lo recoge `record_ai_call` con `provider_error`, ADR-0008).
-- Aditiva: sin aprobación previa de Vidal (ADR-0012, decisión "migraciones aditivas sin preguntar").
--
-- Nota de aplicación: `save_extraction` se amplía como una SOBRECARGA nueva (6 parámetros, sin
-- valor por defecto) en vez de sustituir la de 5 parámetros (ADR-0009). Un `drop function` pidió
-- confirmación interactiva que esta sesión (headless) no pudo responder, así que se evitó por
-- completo: al no compartir número de parámetros con la firma antigua, no hay llamada ambigua.
-- La función de 5 parámetros queda sin uso (el único llamador, `lib/server/extraction.ts`, llama
-- siempre con los 6) — limpieza pendiente para una migración futura con confirmación explícita de
-- Vidal, documentada en MEMORY.md.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-11-20 (migraciones aditivas, ADR-0012).
-- ============================================================

-- ---------- Columna nueva, aditiva ----------
alter table flowpilot.documents
  add column extraction_diagnostic text check (extraction_diagnostic in ('no_text_layer'));

comment on column flowpilot.documents.extraction_diagnostic is
  'Spec 006: no_text_layer si el PDF se abrió pero no tenía capa de texto. Null en cualquier otro caso.';

-- ---------- save_extraction: sobrecarga nueva con el diagnóstico ----------
create function flowpilot.save_extraction(
  p_execution uuid, p_attempt integer, p_kind flowpilot.document_kind, p_extracted jsonb, p_confidence numeric,
  p_diagnostic text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_job flowpilot.jobs%rowtype;
begin
  if p_extracted is null or jsonb_typeof(p_extracted) <> 'object' or p_confidence is null or p_confidence not between 0 and 1 then
    raise exception 'Borrador o confianza no válidos' using errcode = '22023';
  end if;
  if p_diagnostic is not null and p_diagnostic <> 'no_text_layer' then
    raise exception 'Diagnóstico no válido' using errcode = '22023';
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
     set extracted = p_extracted, confidence = p_confidence, kind = p_kind, extraction_diagnostic = p_diagnostic, updated_at = now()
   where d.id = (select e.document_id from flowpilot.executions e where e.id = p_execution);

  insert into flowpilot.execution_steps (execution_id, workspace_id, attempt, step, status)
  values (p_execution, v_job.workspace_id, p_attempt, 'extract', 'ok');
  return 'recorded';
end;
$$;

revoke all on function flowpilot.save_extraction(uuid, integer, flowpilot.document_kind, jsonb, numeric, text)
  from public, anon, authenticated;
grant execute on function flowpilot.save_extraction(uuid, integer, flowpilot.document_kind, jsonb, numeric, text)
  to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes):
--   drop function flowpilot.save_extraction(uuid, integer, flowpilot.document_kind, jsonb, numeric, text);
--   alter table flowpilot.documents drop column extraction_diagnostic;
-- ------------------------------------------------------------
