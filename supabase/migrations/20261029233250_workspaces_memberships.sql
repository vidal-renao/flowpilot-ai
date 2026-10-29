-- ============================================================
-- FlowPilot AI · 0002 · Espacios de trabajo y miembros
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO.
-- Solo crea objetos en el schema `flowpilot`.
-- Referencia auth.users (FK) pero no crea triggers sobre ella.
-- RLS activada y FORZADA en cada tabla (constitución §3.2).
-- Las funciones auxiliares son SECURITY DEFINER propiedad de `postgres`
-- (rolbypassrls = true en Supabase), con search_path vacío.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-10-29 23:32 UTC (OK de Vidal).
-- ============================================================

-- ---------- Tipos ----------
create type flowpilot.member_role as enum ('owner', 'editor', 'reviewer');

-- ---------- Tablas ----------
create table flowpilot.workspaces (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null check (char_length(btrim(name)) between 1 and 120),
  locale                  text not null default 'de' check (locale in ('de', 'en', 'es')),
  plan                    text not null default 'free' check (plan in ('free')),
  data_region             text not null default 'ch' check (data_region in ('ch')),
  retention_days          integer not null default 90 check (retention_days between 30 and 365), -- ADR-0005
  ai_external_consent_at  timestamptz,  -- nDSG: consentimiento para IA fuera de Suiza
  ai_external_consent_by  uuid references auth.users (id) on delete set null,
  created_by              uuid not null references auth.users (id) on delete restrict,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

comment on table flowpilot.workspaces is 'Un espacio por cliente (PYME o cliente de agencia).';
comment on column flowpilot.workspaces.ai_external_consent_at is 'Si es null, la extracción con IA externa (OpenAI/Anthropic) está desactivada.';

create table flowpilot.memberships (
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          flowpilot.member_role not null,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index memberships_user_id_idx on flowpilot.memberships (user_id);

-- ---------- Funciones auxiliares (usadas por las políticas) ----------
create function flowpilot.is_member(ws uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from flowpilot.memberships m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create function flowpilot.has_role(ws uuid, roles flowpilot.member_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from flowpilot.memberships m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any (roles)
  );
$$;

-- Crea un espacio y su propietario en una sola transacción (única vía de alta).
create function flowpilot.create_workspace(p_name text, p_locale text default 'de')
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  insert into flowpilot.workspaces (name, locale, created_by)
  values (btrim(p_name), p_locale, v_uid)
  returning id into v_id;
  insert into flowpilot.memberships (workspace_id, user_id, role)
  values (v_id, v_uid, 'owner');
  return v_id;
end;
$$;

-- ---------- Triggers de integridad (sobre tablas de flowpilot, nunca auth.users) ----------
create function flowpilot.workspaces_before_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  -- Consentimiento de IA: lo sella el servidor, no el cliente.
  if new.ai_external_consent_at is null then
    new.ai_external_consent_by := null;
  elsif old.ai_external_consent_at is null then
    new.ai_external_consent_at := now();
    new.ai_external_consent_by := (select auth.uid());
  else
    new.ai_external_consent_at := old.ai_external_consent_at;
    new.ai_external_consent_by := old.ai_external_consent_by;
  end if;
  return new;
end;
$$;

create trigger workspaces_before_update
before update on flowpilot.workspaces
for each row execute function flowpilot.workspaces_before_update();

-- Cada espacio conserva al menos un propietario.
create function flowpilot.memberships_keep_owner()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.workspace_id <> old.workspace_id)
     and exists (select 1 from flowpilot.workspaces w where w.id = old.workspace_id)
     and not exists (
       select 1 from flowpilot.memberships m
       where m.workspace_id = old.workspace_id and m.role = 'owner' and m.user_id <> old.user_id
     )
  then
    raise exception 'Un espacio debe tener al menos un propietario' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_keep_owner
before update or delete on flowpilot.memberships
for each row execute function flowpilot.memberships_keep_owner();

-- Las claves de una membresía no se cambian: se borra y se crea otra.
create function flowpilot.memberships_immutable_keys()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.workspace_id <> old.workspace_id or new.user_id <> old.user_id then
    raise exception 'workspace_id y user_id no se pueden cambiar' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger memberships_immutable_keys
before update on flowpilot.memberships
for each row execute function flowpilot.memberships_immutable_keys();

-- ---------- RLS ----------
alter table flowpilot.workspaces  enable row level security;
alter table flowpilot.workspaces  force  row level security;
alter table flowpilot.memberships enable row level security;
alter table flowpilot.memberships force  row level security;

-- workspaces: ver si eres miembro; editar si eres propietario.
-- Alta solo vía create_workspace(); borrado solo desde servidor (fase posterior).
create policy workspaces_select on flowpilot.workspaces
  for select to authenticated
  using ((select flowpilot.is_member(id)));

create policy workspaces_update on flowpilot.workspaces
  for update to authenticated
  using ((select flowpilot.has_role(id, array['owner']::flowpilot.member_role[])))
  with check ((select flowpilot.has_role(id, array['owner']::flowpilot.member_role[])));

-- memberships: ver las de tus espacios; el propietario gestiona; cualquiera puede salir.
create policy memberships_select on flowpilot.memberships
  for select to authenticated
  using ((select flowpilot.is_member(workspace_id)));

create policy memberships_insert on flowpilot.memberships
  for insert to authenticated
  with check ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

create policy memberships_update on flowpilot.memberships
  for update to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])))
  with check ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

create policy memberships_delete on flowpilot.memberships
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[]))
  );

-- ---------- Privilegios ----------
-- Tablas: los privilegios por defecto de 0001 dan DML a authenticated; quitamos lo que nunca se usa.
revoke insert, delete on flowpilot.workspaces from authenticated;
revoke all on flowpilot.workspaces, flowpilot.memberships from anon, public;

-- Funciones: nada para anon/public; triggers sin EXECUTE directo.
revoke all on function flowpilot.is_member(uuid)                           from public, anon;
revoke all on function flowpilot.has_role(uuid, flowpilot.member_role[])   from public, anon;
revoke all on function flowpilot.create_workspace(text, text)               from public, anon;
revoke all on function flowpilot.workspaces_before_update()                 from public, anon, authenticated;
revoke all on function flowpilot.memberships_keep_owner()                   from public, anon, authenticated;
revoke all on function flowpilot.memberships_immutable_keys()               from public, anon, authenticated;
grant execute on function flowpilot.is_member(uuid)                         to authenticated, service_role;
grant execute on function flowpilot.has_role(uuid, flowpilot.member_role[]) to authenticated, service_role;
grant execute on function flowpilot.create_workspace(text, text)             to authenticated;
grant usage on type flowpilot.member_role to authenticated, service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra datos de FlowPilot):
--   drop table flowpilot.memberships;
--   drop table flowpilot.workspaces;
--   drop function flowpilot.create_workspace(text, text), flowpilot.has_role(uuid, flowpilot.member_role[]),
--     flowpilot.is_member(uuid), flowpilot.workspaces_before_update(),
--     flowpilot.memberships_keep_owner(), flowpilot.memberships_immutable_keys();
--   drop type flowpilot.member_role;
-- ------------------------------------------------------------
