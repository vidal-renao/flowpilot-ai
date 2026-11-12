-- Simulación mínima de Supabase para tests locales y de CI. NUNCA aplicar en Supabase.
-- © 2026 VIDAL ECOSYSTEM
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
grant usage on schema auth to anon, authenticated, service_role;

-- Igual que en Supabase: pgvector vive en `extensions`, ya instalado. Las migraciones
-- nunca lo instalan ni tocan ese schema; aquí se simula para poder probar en local.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- Igual que en Supabase: el usuario sale del claim `sub` del JWT.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;
