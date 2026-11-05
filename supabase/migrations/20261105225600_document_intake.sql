-- ============================================================
-- FlowPilot AI · 0006 · Entrada de documentos (bloque B1)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`,
-- salvo el bucket privado `flowpilot-documents` (decidido en ADR-0002/0007).
-- ADR-0007: secreto HMAC cifrado en la app (aquí solo texto cifrado), Storage solo
-- desde el servidor, límite de peticiones en la base.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-11-05 22:56 UTC (OK de Vidal).
-- ============================================================

-- ---------- Tipos ----------
create type flowpilot.document_kind    as enum ('factura', 'presupuesto', 'pedido', 'desconocido');
create type flowpilot.document_status  as enum ('recibido', 'extrayendo', 'revision', 'aprobado', 'rechazado', 'fallido');
create type flowpilot.execution_status as enum ('en_cola', 'en_curso', 'completado', 'fallido');
create type flowpilot.job_status       as enum ('pending', 'running', 'done', 'failed');

-- ---------- Fuentes (webhooks por espacio) ----------
create table flowpilot.sources (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references flowpilot.workspaces (id) on delete cascade,
  name                text not null check (char_length(btrim(name)) between 1 and 80),
  kind                text not null default 'webhook' check (kind in ('webhook')),
  secret_ciphertext   text not null check (char_length(secret_ciphertext) between 40 and 512),
  secret_key_version  smallint not null default 1 check (secret_key_version > 0),
  active              boolean not null default true,
  last_used_at        timestamptz,
  created_by          uuid default auth.uid() references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index sources_workspace_idx on flowpilot.sources (workspace_id);
create index sources_created_by_idx on flowpilot.sources (created_by) where created_by is not null;

-- ---------- Documentos ----------
create table flowpilot.documents (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references flowpilot.workspaces (id) on delete cascade,
  source_id      uuid references flowpilot.sources (id) on delete set null,
  uploaded_by    uuid references auth.users (id) on delete set null,
  storage_path   text generated always as (workspace_id::text || '/' || id::text || '.pdf') stored,
  original_name  text not null check (char_length(original_name) between 1 and 255),
  size_bytes     integer not null check (size_bytes > 0 and size_bytes <= 52428800),
  sha256         text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  kind           flowpilot.document_kind not null default 'desconocido',
  status         flowpilot.document_status not null default 'recibido',
  extracted      jsonb,
  confidence     numeric(4,3) check (confidence between 0 and 1),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index documents_storage_path_idx on flowpilot.documents (storage_path);
create index documents_workspace_created_idx on flowpilot.documents (workspace_id, created_at desc);
create index documents_workspace_sha_idx on flowpilot.documents (workspace_id, sha256);
create index documents_source_idx on flowpilot.documents (source_id) where source_id is not null;
create index documents_uploaded_by_idx on flowpilot.documents (uploaded_by) where uploaded_by is not null;

-- ---------- Ejecuciones, pasos y cola ----------
create table flowpilot.executions (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  document_id   uuid not null references flowpilot.documents (id) on delete cascade,
  workflow      text not null default 'documents' check (workflow in ('documents')),
  status        flowpilot.execution_status not null default 'en_cola',
  attempt       smallint not null default 0 check (attempt between 0 and 10),
  last_error    text check (char_length(last_error) <= 500),
  started_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index executions_workspace_created_idx on flowpilot.executions (workspace_id, created_at desc);
create index executions_document_idx on flowpilot.executions (document_id);

create table flowpilot.execution_steps (
  id            bigint generated always as identity primary key,
  execution_id  uuid not null references flowpilot.executions (id) on delete cascade,
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  step          text not null check (step ~ '^[a-z_]{1,40}$'),
  status        text not null check (status in ('ok', 'error')),
  duration_ms   integer check (duration_ms >= 0),
  error_code    text check (error_code ~ '^[a-z_]{1,40}$'),
  created_at    timestamptz not null default now()
);
create index execution_steps_execution_idx on flowpilot.execution_steps (execution_id);
create index execution_steps_workspace_idx on flowpilot.execution_steps (workspace_id);

create table flowpilot.jobs (
  id            bigint generated always as identity primary key,
  execution_id  uuid not null unique references flowpilot.executions (id) on delete cascade,
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  status        flowpilot.job_status not null default 'pending',
  attempts      smallint not null default 0,
  run_after     timestamptz not null default now(),
  locked_at     timestamptz,
  locked_by     text check (char_length(locked_by) <= 80),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index jobs_pending_idx on flowpilot.jobs (run_after) where status = 'pending';
create index jobs_workspace_idx on flowpilot.jobs (workspace_id);

-- ---------- Protección del webhook (solo servidor) ----------
create table flowpilot.rate_limits (
  source_id     uuid not null references flowpilot.sources (id) on delete cascade,
  window_start  timestamptz not null,
  hits          integer not null default 0,
  primary key (source_id, window_start)
);

create table flowpilot.webhook_replays (
  signature_hash  text primary key check (signature_hash ~ '^[0-9a-f]{64}$'),
  seen_at         timestamptz not null default now()
);
create index webhook_replays_seen_idx on flowpilot.webhook_replays (seen_at);

-- ---------- Auditoría: nuevos tipos de objetivo ----------
alter table flowpilot.audit_log drop constraint audit_log_target_type_check;
alter table flowpilot.audit_log add constraint audit_log_target_type_check
  check (target_type in ('workspace', 'membership', 'invitation', 'source', 'document'));

-- ---------- Funciones ----------
-- Comprobación previa del webhook: fuente activa, firma no repetida, límite por minuto.
-- Devuelve 'ok' | 'inactive' | 'replay' | 'rate_limited'. Solo service_role.
create function flowpilot.webhook_gate(p_source uuid, p_signature_hash text, p_limit integer)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_active boolean;
  v_hits   integer;
begin
  select s.active into v_active from flowpilot.sources s where s.id = p_source;
  if v_active is distinct from true then
    return 'inactive';
  end if;

  delete from flowpilot.webhook_replays where seen_at < now() - interval '10 minutes';
  insert into flowpilot.webhook_replays (signature_hash) values (p_signature_hash)
  on conflict (signature_hash) do nothing;
  if not found then
    return 'replay';
  end if;

  delete from flowpilot.rate_limits where source_id = p_source and window_start < now() - interval '1 hour';
  insert into flowpilot.rate_limits (source_id, window_start, hits)
  values (p_source, date_trunc('minute', now()), 1)
  on conflict (source_id, window_start) do update set hits = flowpilot.rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > greatest(p_limit, 1) then
    return 'rate_limited';
  end if;

  return 'ok';
end;
$$;

-- Registra un documento ya subido a Storage: documento + ejecución + job + auditoría,
-- en una transacción. Solo service_role (la app ya comprobó firma o permisos).
create function flowpilot.ingest_document(
  p_document     uuid,
  p_workspace    uuid,
  p_source       uuid,
  p_uploaded_by  uuid,
  p_original     text,
  p_size         integer,
  p_sha256       text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_execution uuid;
begin
  if (p_source is null) = (p_uploaded_by is null) then
    raise exception 'Indica fuente o usuario, no ambos' using errcode = '22023';
  end if;
  if p_source is not null and not exists (
    select 1 from flowpilot.sources s where s.id = p_source and s.workspace_id = p_workspace and s.active
  ) then
    raise exception 'Fuente no válida' using errcode = '42501';
  end if;
  if p_uploaded_by is not null and not exists (
    select 1 from flowpilot.memberships m
     where m.workspace_id = p_workspace and m.user_id = p_uploaded_by and m.role in ('owner', 'editor')
  ) then
    raise exception 'Sin permiso para subir' using errcode = '42501';
  end if;

  insert into flowpilot.documents (id, workspace_id, source_id, uploaded_by, original_name, size_bytes, sha256)
  values (p_document, p_workspace, p_source, p_uploaded_by, left(btrim(p_original), 255), p_size, p_sha256);

  insert into flowpilot.executions (workspace_id, document_id)
  values (p_workspace, p_document)
  returning id into v_execution;

  insert into flowpilot.jobs (execution_id, workspace_id) values (v_execution, p_workspace);

  if p_source is not null then
    update flowpilot.sources set last_used_at = now() where id = p_source;
  end if;

  insert into flowpilot.audit_log (workspace_id, actor_id, action, target_type, target_id, details)
  values (p_workspace, p_uploaded_by, 'document.received', 'document', p_document::text,
          jsonb_build_object('via', case when p_source is null then 'upload' else 'webhook' end, 'size', p_size));

  return v_execution;
end;
$$;

-- ---------- Triggers ----------
create function flowpilot.sources_before_write()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.workspace_id := old.workspace_id;
    new.kind := old.kind;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- last_used_at no se fija: los clientes no tienen privilegio sobre esa columna
    -- y el servidor la actualiza en ingest_document.
    new.updated_at := now();
  else
    new.created_by := coalesce((select auth.uid()), new.created_by);
    new.last_used_at := null;
  end if;
  return new;
end;
$$;

create trigger sources_before_write before insert or update on flowpilot.sources
  for each row execute function flowpilot.sources_before_write();

create function flowpilot.audit_sources()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform flowpilot.write_audit(new.workspace_id, 'source.created', 'source', new.id::text, '{}'::jsonb);
  else
    if new.secret_ciphertext is distinct from old.secret_ciphertext then
      perform flowpilot.write_audit(new.workspace_id, 'source.rotated', 'source', new.id::text, '{}'::jsonb);
    end if;
    if new.active is distinct from old.active then
      perform flowpilot.write_audit(new.workspace_id,
        case when new.active then 'source.enabled' else 'source.disabled' end, 'source', new.id::text, '{}'::jsonb);
    end if;
  end if;
  return null;
end;
$$;

create trigger sources_audit after insert or update on flowpilot.sources
  for each row execute function flowpilot.audit_sources();

-- ---------- RLS ----------
alter table flowpilot.sources          enable row level security;
alter table flowpilot.sources          force  row level security;
alter table flowpilot.documents        enable row level security;
alter table flowpilot.documents        force  row level security;
alter table flowpilot.executions       enable row level security;
alter table flowpilot.executions       force  row level security;
alter table flowpilot.execution_steps  enable row level security;
alter table flowpilot.execution_steps  force  row level security;
alter table flowpilot.jobs             enable row level security;
alter table flowpilot.jobs             force  row level security;
alter table flowpilot.rate_limits      enable row level security;
alter table flowpilot.rate_limits      force  row level security;
alter table flowpilot.webhook_replays  enable row level security;
alter table flowpilot.webhook_replays  force  row level security;

-- Fuentes: los miembros las ven (sin el secreto: privilegios por columna); el propietario las gestiona.
create policy sources_select on flowpilot.sources for select to authenticated
  using ((select flowpilot.is_member(workspace_id)));
create policy sources_insert on flowpilot.sources for insert to authenticated
  with check ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));
create policy sources_update on flowpilot.sources for update to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])))
  with check ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

-- Documentos, ejecuciones y pasos: solo lectura para miembros; escritura solo desde el servidor.
create policy documents_select on flowpilot.documents for select to authenticated
  using ((select flowpilot.is_member(workspace_id)));
create policy executions_select on flowpilot.executions for select to authenticated
  using ((select flowpilot.is_member(workspace_id)));
create policy execution_steps_select on flowpilot.execution_steps for select to authenticated
  using ((select flowpilot.is_member(workspace_id)));
create policy jobs_select on flowpilot.jobs for select to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

-- Tablas internas: denegación explícita para clientes (service_role las usa vía funciones).
create policy rate_limits_deny on flowpilot.rate_limits for select to authenticated using (false);
create policy webhook_replays_deny on flowpilot.webhook_replays for select to authenticated using (false);

-- ---------- Privilegios ----------
revoke all on flowpilot.sources, flowpilot.documents, flowpilot.executions, flowpilot.execution_steps,
              flowpilot.jobs, flowpilot.rate_limits, flowpilot.webhook_replays from anon, public, authenticated;

grant select (id, workspace_id, name, kind, active, last_used_at, created_by, created_at, updated_at)
  on flowpilot.sources to authenticated;
grant insert (workspace_id, name, secret_ciphertext, secret_key_version) on flowpilot.sources to authenticated;
grant update (name, active, secret_ciphertext, secret_key_version) on flowpilot.sources to authenticated;

grant select on flowpilot.documents, flowpilot.executions, flowpilot.execution_steps, flowpilot.jobs to authenticated;

revoke all on function flowpilot.webhook_gate(uuid, text, integer)                                   from public, anon, authenticated;
revoke all on function flowpilot.ingest_document(uuid, uuid, uuid, uuid, text, integer, text)       from public, anon, authenticated;
revoke all on function flowpilot.sources_before_write()                                              from public, anon, authenticated;
revoke all on function flowpilot.audit_sources()                                                     from public, anon, authenticated;
grant execute on function flowpilot.webhook_gate(uuid, text, integer)                                to service_role;
grant execute on function flowpilot.ingest_document(uuid, uuid, uuid, uuid, text, integer, text)    to service_role;
grant usage on type flowpilot.document_kind, flowpilot.document_status, flowpilot.execution_status,
                    flowpilot.job_status to authenticated, service_role;

-- ---------- Bucket privado (solo en Supabase; los tests locales no tienen `storage`) ----------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('flowpilot-documents', 'flowpilot-documents', false, 10485760, array['application/pdf'])
    on conflict (id) do nothing;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra documentos y fuentes):
--   drop table flowpilot.webhook_replays, flowpilot.rate_limits, flowpilot.jobs, flowpilot.execution_steps,
--     flowpilot.executions, flowpilot.documents, flowpilot.sources;
--   drop function flowpilot.ingest_document(uuid, uuid, uuid, uuid, text, integer, text),
--     flowpilot.webhook_gate(uuid, text, integer), flowpilot.audit_sources(), flowpilot.sources_before_write();
--   drop type flowpilot.job_status, flowpilot.execution_status, flowpilot.document_status, flowpilot.document_kind;
--   (restaurar el check de audit_log.target_type sin 'source' y 'document' si no quedan filas con ellos)
--   El bucket solo se borra vacío y desde el Dashboard.
-- ------------------------------------------------------------
