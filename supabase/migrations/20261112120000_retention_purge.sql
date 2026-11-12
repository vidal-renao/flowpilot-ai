-- ============================================================
-- FlowPilot AI · 0011 · Purga por retención (bloque B9)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- ADR-0005: 90 días para documentos y leads (plazo propio de cada espacio en
-- `workspaces.retention_days`, 30–365), 12 meses para ejecuciones y auditoría.
-- Constitución §5.5 (retención documentada) y §5.3 (`audit_log` solo inserción).
--
-- Qué borra:
--   · Datos extraídos de documentos terminales (`aprobado`, `rechazado`) pasados de plazo:
--     `extracted`, `reviewed`, `validation` y `confidence` a null, y su embedding se borra.
--     Los metadatos se quedan.
--   · Ejecuciones terminales (`completado`, `fallido`) de más de 12 meses, y con ellas
--     sus pasos (`execution_steps`), sus llamadas a la IA (`ai_calls`) y su trabajo (`jobs`),
--     todos por cascada.
--
-- Qué NO borra, a propósito:
--   · `audit_log`: es solo inserción y sus triggers bloquean DELETE incluso al dueño.
--     ADR-0005 pide purgarlo a los 12 meses «por job con rol dedicado»: eso contradice la
--     constitución §5.3 y exige un ADR propio y el OK de Vidal. Aquí no se fuerza.
--   · El objeto PDF en Storage: SQL no lo alcanza. `purge_expired` devuelve las rutas y
--     `POST /api/maintenance/purge` las borra con el cliente admin; luego confirma con
--     `mark_storage_purged`. Hasta esa confirmación el objeto se vuelve a ofrecer: así un
--     fallo de red no deja un PDF huérfano sin que nadie lo reclame.
--   · Documentos en `revision`, `recibido`, `extrayendo` o `fallido`: no son terminales y
--     ADR-0005 no les fija plazo. Se quedan como están (ver `docs/SECURITY.md`, RR-6).
--   · Leads: la tabla no existe todavía (el primer destino es CSV, ADR-0004).
--
-- Un borrado es irreversible: la función es conservadora, tiene prueba en seco
-- (`p_dry_run`), límite por pasada y tests en `tests/rls/retention.test.ts`.
-- Estado: SIN APLICAR en Zúrich. La aplica Vidal.
-- ============================================================

-- ---------- Marcas de purga (idempotencia y reintento de Storage) ----------
alter table flowpilot.documents
  add column purged_at         timestamptz,
  add column storage_purged_at timestamptz;

comment on column flowpilot.documents.purged_at is 'Cuándo se vaciaron los datos extraídos por retención (ADR-0005).';
comment on column flowpilot.documents.storage_purged_at is 'Cuándo se borró el PDF del bucket. Null = pendiente de borrar.';

create index documents_retention_idx
  on flowpilot.documents (workspace_id, coalesce(reviewed_at, updated_at))
  where status in ('aprobado', 'rechazado') and (purged_at is null or storage_purged_at is null);

create index executions_retention_idx
  on flowpilot.executions (created_at)
  where status in ('completado', 'fallido');

-- ---------- Auditoría: nuevo tipo de objetivo ----------
alter table flowpilot.audit_log drop constraint audit_log_target_type_check;
alter table flowpilot.audit_log add constraint audit_log_target_type_check
  check (target_type in ('workspace', 'membership', 'invitation', 'source', 'document', 'execution', 'export', 'retention'));

-- ---------- Candidatos: documentos terminales pasados del plazo de su espacio ----------
-- `p_limit` null = sin límite. Solo devuelve lo que aún tiene trabajo pendiente, para que
-- una pasada posterior no vuelva a contar lo ya purgado.
create function flowpilot.retention_candidates(p_workspace uuid default null, p_limit integer default null)
returns table (id uuid, workspace_id uuid, storage_path text, expired_at timestamptz, purged_at timestamptz, storage_purged_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.workspace_id, d.storage_path, coalesce(d.reviewed_at, d.updated_at), d.purged_at, d.storage_purged_at
    from flowpilot.documents d
    join flowpilot.workspaces w on w.id = d.workspace_id
   where (p_workspace is null or d.workspace_id = p_workspace)
     and d.status in ('aprobado', 'rechazado')
     and coalesce(d.reviewed_at, d.updated_at) < now() - make_interval(days => w.retention_days)
     and (d.purged_at is null or d.storage_purged_at is null)
   order by coalesce(d.reviewed_at, d.updated_at)
   limit p_limit;
$$;

-- ---------- Candidatos: ejecuciones terminales de más de 12 meses ----------
-- Nunca una ejecución en cola o en curso, ni una con trabajo pendiente o en marcha.
create function flowpilot.retention_expired_executions(p_workspace uuid default null, p_limit integer default null)
returns table (id uuid, workspace_id uuid, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.workspace_id, e.created_at
    from flowpilot.executions e
   where (p_workspace is null or e.workspace_id = p_workspace)
     and e.status in ('completado', 'fallido')
     and e.created_at < now() - interval '12 months'
     and not exists (
       select 1 from flowpilot.jobs j where j.execution_id = e.id and j.status in ('pending', 'running')
     )
   order by e.created_at
   limit p_limit;
$$;

-- ---------- Purga ----------
-- Devuelve: { dryRun, documentsCleared, executionsDeleted, storage: [{workspaceId, documentId, path}] }
-- `p_dry_run` = true no escribe nada (tampoco auditoría) y solo cuenta.
create function flowpilot.purge_expired(
  p_workspace uuid default null,
  p_limit integer default 500,
  p_dry_run boolean default false
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_limit       integer := least(greatest(coalesce(p_limit, 500), 1), 5000);
  v_storage     jsonb := '[]'::jsonb;
  v_by_ws_docs  jsonb := '{}'::jsonb;
  v_by_ws_exec  jsonb := '{}'::jsonb;
  v_docs        integer := 0;
  v_executions  integer := 0;
  r             record;
begin
  -- Objetos de Storage pendientes de borrar (se calcula igual en seco y de verdad).
  select coalesce(
           jsonb_agg(jsonb_build_object('workspaceId', c.workspace_id, 'documentId', c.id, 'path', c.storage_path)
                     order by c.expired_at),
           '[]'::jsonb)
    into v_storage
    from (
      select c0.id, c0.workspace_id, c0.storage_path, c0.expired_at
        from flowpilot.retention_candidates(p_workspace, null) c0
       where c0.storage_purged_at is null
       order by c0.expired_at
       limit v_limit
    ) c;

  if p_dry_run then
    select count(*) into v_docs
      from (
        select 1 from flowpilot.retention_candidates(p_workspace, null) c
         where c.purged_at is null
         order by c.expired_at
         limit v_limit
      ) s;
    select count(*) into v_executions from flowpilot.retention_expired_executions(p_workspace, v_limit);
    return jsonb_build_object('dryRun', true, 'documentsCleared', v_docs,
                              'executionsDeleted', v_executions, 'storage', v_storage);
  end if;

  -- 1) Vaciar los datos extraídos; los metadatos se conservan (ADR-0005).
  with pending as materialized (
    select c.id from flowpilot.retention_candidates(p_workspace, null) c
     where c.purged_at is null
     order by c.expired_at
     limit v_limit
  ), cleared as (
    update flowpilot.documents d
       set extracted  = null,
           reviewed   = null,
           validation = null,
           confidence = null,
           purged_at  = now(),
           updated_at = now()
      from pending p
     where d.id = p.id
    returning d.workspace_id
  )
  select coalesce(jsonb_object_agg(g.workspace_id::text, g.n), '{}'::jsonb), coalesce(sum(g.n), 0)::integer
    into v_by_ws_docs, v_docs
    from (select c.workspace_id, count(*) as n from cleared c group by c.workspace_id) g;

  -- 1b) Los embeddings son dato personal derivado (ADR-0012 §4): se van con los datos extraídos.
  -- La guarda permite aplicar esta migración antes que la de embeddings (0011).
  if to_regclass('flowpilot.document_embeddings') is not null then
    delete from flowpilot.document_embeddings e
     using flowpilot.documents d
     where d.id = e.document_id and d.purged_at is not null;
  end if;

  -- 2) Borrar ejecuciones terminales de más de 12 meses (pasos, ai_calls y jobs por cascada).
  with expired as materialized (
    select x.id from flowpilot.retention_expired_executions(p_workspace, v_limit) x
  ), gone as (
    delete from flowpilot.executions e
     where e.id in (select expired.id from expired)
    returning e.workspace_id
  )
  select coalesce(jsonb_object_agg(g.workspace_id::text, g.n), '{}'::jsonb), coalesce(sum(g.n), 0)::integer
    into v_by_ws_exec, v_executions
    from (select x.workspace_id, count(*) as n from gone x group by x.workspace_id) g;

  -- 3) Una entrada de auditoría por lote y por espacio (ADR-0005), sin datos personales.
  for r in
    select s.ws,
           coalesce((v_by_ws_docs ->> s.ws)::integer, 0) as docs,
           coalesce((v_by_ws_exec ->> s.ws)::integer, 0) as executions
      from (
        select jsonb_object_keys(v_by_ws_docs) as ws
        union
        select jsonb_object_keys(v_by_ws_exec) as ws
      ) s
  loop
    perform flowpilot.audit_as(null::uuid, r.ws::uuid, 'retention.purged', 'retention', r.ws,
                               jsonb_build_object('documents', r.docs, 'executions', r.executions));
  end loop;

  return jsonb_build_object('dryRun', false, 'documentsCleared', v_docs,
                            'executionsDeleted', v_executions, 'storage', v_storage);
end;
$$;

-- ---------- Confirmar que el PDF ya no está en el bucket ----------
-- Solo marca documentos que siguen siendo candidatos: así una llamada con ids
-- cualesquiera no puede marcar un documento que todavía está dentro de su plazo.
create function flowpilot.mark_storage_purged(p_documents uuid[])
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_by_ws jsonb := '{}'::jsonb;
  v_total integer := 0;
  r       record;
begin
  with target as materialized (
    select c.id from flowpilot.retention_candidates(null, null) c
     where c.storage_purged_at is null
       and c.id = any (coalesce(p_documents, '{}'::uuid[]))
  ), marked as (
    update flowpilot.documents d
       set storage_purged_at = now(), updated_at = now()
      from target t
     where d.id = t.id
    returning d.workspace_id
  )
  select coalesce(jsonb_object_agg(g.workspace_id::text, g.n), '{}'::jsonb), coalesce(sum(g.n), 0)::integer
    into v_by_ws, v_total
    from (select m.workspace_id, count(*) as n from marked m group by m.workspace_id) g;

  for r in select s.ws, (v_by_ws ->> s.ws)::integer as n from (select jsonb_object_keys(v_by_ws) as ws) s loop
    perform flowpilot.audit_as(null::uuid, r.ws::uuid, 'retention.storage_purged', 'retention', r.ws,
                               jsonb_build_object('documents', r.n));
  end loop;

  return v_total;
end;
$$;

-- ---------- Privilegios ----------
-- `flowpilot` concede execute por defecto a `authenticated` (migración 0001): hay que revocar.
revoke all on function flowpilot.retention_candidates(uuid, integer)          from public, anon, authenticated;
revoke all on function flowpilot.retention_expired_executions(uuid, integer)  from public, anon, authenticated;
revoke all on function flowpilot.purge_expired(uuid, integer, boolean)        from public, anon, authenticated;
revoke all on function flowpilot.mark_storage_purged(uuid[])                  from public, anon, authenticated;
grant execute on function flowpilot.retention_candidates(uuid, integer)         to service_role;
grant execute on function flowpilot.retention_expired_executions(uuid, integer) to service_role;
grant execute on function flowpilot.purge_expired(uuid, integer, boolean)       to service_role;
grant execute on function flowpilot.mark_storage_purged(uuid[])                 to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; no devuelve los datos ya purgados):
--   drop function flowpilot.mark_storage_purged(uuid[]), flowpilot.purge_expired(uuid, integer, boolean),
--     flowpilot.retention_expired_executions(uuid, integer), flowpilot.retention_candidates(uuid, integer);
--   drop index flowpilot.executions_retention_idx, flowpilot.documents_retention_idx;
--   alter table flowpilot.documents drop column storage_purged_at, drop column purged_at;
--   (restaurar el check de audit_log.target_type sin 'retention' si no quedan filas con él)
-- ------------------------------------------------------------
