-- ============================================================
-- FlowPilot AI · 0005 · Invitaciones pendientes visibles para el invitado
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- Petición de Vidal (2026-10-30): el invitado ve en su panel las invitaciones
-- dirigidas a su email y las acepta sin buscar el enlace. Misma seguridad que el
-- enlace: el email de la sesión (verificado por Supabase Auth) debe coincidir.
-- Estado: APLICADA en upuhppsbolpdpaighzfq el 2026-10-30 01:11 UTC (OK de Vidal).
-- ============================================================

-- Email de la sesión actual (en minúsculas) o null.
create function flowpilot.current_email()
returns text
language sql stable security definer set search_path = ''
as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid());
$$;

-- Invitaciones vigentes para el usuario de la sesión. No expone token ni hash.
create function flowpilot.my_pending_invitations()
returns table (id uuid, workspace_id uuid, workspace_name text, role flowpilot.member_role, expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.workspace_id, w.name, i.role, i.expires_at
    from flowpilot.invitations i
    join flowpilot.workspaces w on w.id = i.workspace_id
   where i.accepted_at is null
     and i.expires_at > now()
     and i.email = flowpilot.current_email()
     and not exists (select 1 from flowpilot.memberships m
                      where m.workspace_id = i.workspace_id and m.user_id = (select auth.uid()))
   order by i.created_at desc;
$$;

-- Acepta por id (desde el panel). Mismas comprobaciones que accept_invitation(token).
create function flowpilot.accept_invitation_by_id(p_invitation uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv flowpilot.invitations%rowtype;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;

  select * into v_inv from flowpilot.invitations where id = p_invitation for update;

  if not found or v_inv.accepted_at is not null or v_inv.expires_at < now() then
    raise exception 'Invitación no válida o caducada' using errcode = 'P0002';
  end if;
  if flowpilot.current_email() is distinct from v_inv.email then
    raise exception 'Esta invitación es para otro email' using errcode = '42501';
  end if;

  insert into flowpilot.memberships (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_uid, v_inv.role)
  on conflict (workspace_id, user_id) do nothing;

  update flowpilot.invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;

  perform flowpilot.write_audit(v_inv.workspace_id, 'invitation.accepted', 'invitation', v_inv.id::text,
                                jsonb_build_object('role', v_inv.role, 'via', 'panel'));
  return v_inv.workspace_id;
end;
$$;

revoke all on function flowpilot.current_email()                 from public, anon, authenticated;
revoke all on function flowpilot.my_pending_invitations()        from public, anon;
revoke all on function flowpilot.accept_invitation_by_id(uuid)   from public, anon;
grant execute on function flowpilot.my_pending_invitations()      to authenticated;
grant execute on function flowpilot.accept_invitation_by_id(uuid) to authenticated;

-- ------------------------------------------------------------
-- Rollback:
--   drop function flowpilot.accept_invitation_by_id(uuid), flowpilot.my_pending_invitations(), flowpilot.current_email();
-- ------------------------------------------------------------
