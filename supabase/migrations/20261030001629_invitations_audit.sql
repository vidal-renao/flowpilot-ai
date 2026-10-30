-- ============================================================
-- FlowPilot AI · 0004 · Invitaciones por enlace y registro de auditoría
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- Decisiones de Vidal (2026-10-30): invitación por enlace de un solo uso (sin email
-- automático hasta fase 2) y audit_log solo inserción desde ya.
-- El token de invitación nunca se guarda: solo su SHA-256.
-- El audit_log no guarda emails ni contenido: ids, rol y acción.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-10-30 00:16 UTC (OK de Vidal).
-- ============================================================

-- ---------- Auditoría (solo inserción) ----------
create table flowpilot.audit_log (
  id            bigint generated always as identity primary key,
  workspace_id  uuid,  -- sin FK a propósito: el registro sobrevive al espacio
  actor_id      uuid,  -- auth.uid() en el momento; null = sistema
  action        text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_type   text check (target_type in ('workspace', 'membership', 'invitation')),
  target_id     text,
  details       jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 2048),
  created_at    timestamptz not null default now()
);

create index audit_log_workspace_created_idx on flowpilot.audit_log (workspace_id, created_at desc);

comment on table flowpilot.audit_log is 'Solo inserción (constitución §5.3). Sin emails ni contenido de documentos.';

-- Escritura interna: solo la usan los triggers (SECURITY DEFINER), nunca los clientes.
create function flowpilot.write_audit(
  p_workspace uuid, p_action text, p_target_type text, p_target_id text, p_details jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = ''
as $$
  insert into flowpilot.audit_log (workspace_id, actor_id, action, target_type, target_id, details)
  values (p_workspace, (select auth.uid()), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb));
$$;

create function flowpilot.audit_log_append_only()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'audit_log es solo inserción' using errcode = '42501';
end;
$$;

create trigger audit_log_no_update before update on flowpilot.audit_log
  for each row execute function flowpilot.audit_log_append_only();
create trigger audit_log_no_delete before delete on flowpilot.audit_log
  for each row execute function flowpilot.audit_log_append_only();
create trigger audit_log_no_truncate before truncate on flowpilot.audit_log
  for each statement execute function flowpilot.audit_log_append_only();
-- La purga por retención (ADR-0005) llegará con un rol dedicado y su propio ADR.

-- ---------- Invitaciones ----------
create table flowpilot.invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  email         text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 254 and email like '%_@_%'),
  role          flowpilot.member_role not null check (role <> 'owner'),
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by    uuid not null references auth.users (id) on delete cascade,
  expires_at    timestamptz not null default now() + interval '7 days',
  accepted_at   timestamptz,
  accepted_by   uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);

create unique index invitations_one_pending_per_email
  on flowpilot.invitations (workspace_id, email) where accepted_at is null;
create index invitations_invited_by_idx on flowpilot.invitations (invited_by);
create index invitations_accepted_by_idx on flowpilot.invitations (accepted_by) where accepted_by is not null;

-- Crea (o renueva) una invitación. Devuelve el token en claro UNA sola vez.
create function flowpilot.create_invitation(p_workspace uuid, p_email text, p_role flowpilot.member_role)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_email text := lower(btrim(p_email));
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id    uuid;
begin
  if v_uid is null or not flowpilot.has_role(p_workspace, array['owner']::flowpilot.member_role[]) then
    raise exception 'Solo el propietario puede invitar' using errcode = '42501';
  end if;
  if p_role = 'owner' then
    raise exception 'No se puede invitar como propietario' using errcode = '23514';
  end if;

  -- Una sola invitación pendiente por email: si existe, se renueva (token, rol, caducidad).
  insert into flowpilot.invitations (workspace_id, email, role, token_hash, invited_by)
  values (p_workspace, v_email, p_role, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid)
  on conflict (workspace_id, email) where accepted_at is null do update
    set role = excluded.role, token_hash = excluded.token_hash, invited_by = excluded.invited_by,
        expires_at = now() + interval '7 days', created_at = now()
  returning id into v_id;

  perform flowpilot.write_audit(p_workspace, 'invitation.created', 'invitation', v_id::text,
                                jsonb_build_object('role', p_role));
  return v_token;
end;
$$;

-- Acepta una invitación con el usuario de la sesión. Devuelve el espacio.
create function flowpilot.accept_invitation(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_email text;
  v_inv   flowpilot.invitations%rowtype;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;

  select * into v_inv from flowpilot.invitations
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
   for update;

  if not found or v_inv.accepted_at is not null or v_inv.expires_at < now() then
    raise exception 'Invitación no válida o caducada' using errcode = 'P0002';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = v_uid;
  if v_email is distinct from v_inv.email then
    raise exception 'Esta invitación es para otro email' using errcode = '42501';
  end if;

  insert into flowpilot.memberships (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_uid, v_inv.role)
  on conflict (workspace_id, user_id) do nothing;

  update flowpilot.invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;

  perform flowpilot.write_audit(v_inv.workspace_id, 'invitation.accepted', 'invitation', v_inv.id::text,
                                jsonb_build_object('role', v_inv.role));
  return v_inv.workspace_id;
end;
$$;

-- ---------- Triggers de auditoría ----------
create function flowpilot.audit_workspaces()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform flowpilot.write_audit(new.id, 'workspace.created', 'workspace', new.id::text,
                                  jsonb_build_object('locale', new.locale));
  else
    if new.ai_external_consent_at is distinct from old.ai_external_consent_at then
      perform flowpilot.write_audit(new.id,
        case when new.ai_external_consent_at is null then 'ai_consent.revoked' else 'ai_consent.granted' end,
        'workspace', new.id::text, '{}'::jsonb);
    end if;
    if new.retention_days is distinct from old.retention_days then
      perform flowpilot.write_audit(new.id, 'workspace.retention_changed', 'workspace', new.id::text,
        jsonb_build_object('from', old.retention_days, 'to', new.retention_days));
    end if;
    if new.name is distinct from old.name or new.locale is distinct from old.locale then
      perform flowpilot.write_audit(new.id, 'workspace.updated', 'workspace', new.id::text, '{}'::jsonb);
    end if;
  end if;
  return null;
end;
$$;

create trigger workspaces_audit after insert or update on flowpilot.workspaces
  for each row execute function flowpilot.audit_workspaces();

create function flowpilot.audit_memberships()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform flowpilot.write_audit(new.workspace_id, 'member.added', 'membership', new.user_id::text,
                                  jsonb_build_object('role', new.role));
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      perform flowpilot.write_audit(new.workspace_id, 'member.role_changed', 'membership', new.user_id::text,
                                    jsonb_build_object('from', old.role, 'to', new.role));
    end if;
  else
    perform flowpilot.write_audit(old.workspace_id, 'member.removed', 'membership', old.user_id::text,
                                  jsonb_build_object('role', old.role));
  end if;
  return null;
end;
$$;

create trigger memberships_audit after insert or update or delete on flowpilot.memberships
  for each row execute function flowpilot.audit_memberships();

create function flowpilot.audit_invitations()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Retirada de una invitación pendiente por el propietario.
  if old.accepted_at is null and (select auth.uid()) is not null then
    perform flowpilot.write_audit(old.workspace_id, 'invitation.revoked', 'invitation', old.id::text,
                                  jsonb_build_object('role', old.role));
  end if;
  return null;
end;
$$;

create trigger invitations_audit after delete on flowpilot.invitations
  for each row execute function flowpilot.audit_invitations();

-- ---------- RLS ----------
alter table flowpilot.audit_log   enable row level security;
alter table flowpilot.audit_log   force  row level security;
alter table flowpilot.invitations enable row level security;
alter table flowpilot.invitations force  row level security;

create policy audit_log_select on flowpilot.audit_log
  for select to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

create policy invitations_select on flowpilot.invitations
  for select to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

create policy invitations_delete on flowpilot.invitations
  for delete to authenticated
  using ((select flowpilot.has_role(workspace_id, array['owner']::flowpilot.member_role[])));

-- ---------- Privilegios ----------
revoke all on flowpilot.audit_log, flowpilot.invitations from anon, public;
revoke insert, update, delete, truncate on flowpilot.audit_log from authenticated, service_role;
revoke insert, update, truncate on flowpilot.invitations from authenticated;
revoke all on sequence flowpilot.audit_log_id_seq from anon, public, authenticated;

revoke all on function flowpilot.write_audit(uuid, text, text, text, jsonb)                  from public, anon, authenticated;
revoke all on function flowpilot.audit_log_append_only()                                     from public, anon, authenticated;
revoke all on function flowpilot.audit_workspaces()                                          from public, anon, authenticated;
revoke all on function flowpilot.audit_memberships()                                         from public, anon, authenticated;
revoke all on function flowpilot.audit_invitations()                                         from public, anon, authenticated;
revoke all on function flowpilot.create_invitation(uuid, text, flowpilot.member_role)        from public, anon;
revoke all on function flowpilot.accept_invitation(text)                                     from public, anon;
grant execute on function flowpilot.create_invitation(uuid, text, flowpilot.member_role)     to authenticated;
grant execute on function flowpilot.accept_invitation(text)                                  to authenticated;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra invitaciones y auditoría):
--   drop trigger workspaces_audit on flowpilot.workspaces;
--   drop trigger memberships_audit on flowpilot.memberships;
--   drop table flowpilot.invitations;
--   drop trigger audit_log_no_truncate on flowpilot.audit_log; drop trigger audit_log_no_delete on flowpilot.audit_log;
--   drop table flowpilot.audit_log;
--   drop function flowpilot.accept_invitation(text), flowpilot.create_invitation(uuid, text, flowpilot.member_role),
--     flowpilot.audit_invitations(), flowpilot.audit_memberships(), flowpilot.audit_workspaces(),
--     flowpilot.audit_log_append_only(), flowpilot.write_audit(uuid, text, text, text, jsonb);
-- ------------------------------------------------------------
