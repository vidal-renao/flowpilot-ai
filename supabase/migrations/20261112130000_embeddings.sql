-- ============================================================
-- FlowPilot AI · 0011 · Embeddings y sugerencia de categoría contable (bloque B11)
-- © 2026 VIDAL ECOSYSTEM
--
-- Proyecto: upuhppsbolpdpaighzfq (Zúrich) — COMPARTIDO. Solo schema `flowpilot`.
-- ADR-0012 decisión 4: pgvector + `gte-small` dentro de Supabase (Edge Function
-- `flowpilot-embed`, 384 dimensiones). La extensión `vector` ya está instalada en el
-- schema `extensions`: aquí solo se usa, nunca se instala ni se toca ese schema.
-- La sugerencia NUNCA escribe el dato final (constitución §4.1): se propone y decide
-- una persona con `set_category`. Los vectores son dato personal derivado: se borran
-- con su documento (`on delete cascade`) y heredan la retención de ADR-0005.
-- Estado: SIN APLICAR en Zúrich (la aplica Vidal).
-- ============================================================

alter table flowpilot.documents
  add column category text check (category is null or char_length(category) between 1 and 60);

-- ---------- Vectores: uno por documento ----------
create table flowpilot.document_embeddings (
  document_id   uuid primary key references flowpilot.documents (id) on delete cascade,
  workspace_id  uuid not null references flowpilot.workspaces (id) on delete cascade,
  content       text not null,
  embedding     extensions.vector(384) not null,
  model         text not null,
  created_at    timestamptz not null default now()
);

create index document_embeddings_workspace_idx on flowpilot.document_embeddings (workspace_id);
create index document_embeddings_embedding_idx on flowpilot.document_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

-- ---------- RLS: los miembros leen; nadie escribe desde el cliente ----------
alter table flowpilot.document_embeddings enable row level security;
alter table flowpilot.document_embeddings force  row level security;

create policy document_embeddings_select on flowpilot.document_embeddings for select to authenticated
  using ((select flowpilot.is_member(workspace_id)));

-- ---------- Guardar el vector (solo servidor; el espacio sale del documento) ----------
-- Devuelve 'saved' | 'not_found'.
create function flowpilot.save_embedding(
  p_document uuid, p_content text, p_embedding extensions.vector, p_model text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  if p_embedding is null or extensions.vector_dims(p_embedding) <> 384 then
    raise exception 'El vector debe tener 384 dimensiones' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_content, ''))) = 0 or char_length(btrim(coalesce(p_model, ''))) = 0 then
    raise exception 'Contenido y modelo son obligatorios' using errcode = '22023';
  end if;

  select d.workspace_id into v_workspace from flowpilot.documents d where d.id = p_document;
  if not found then
    return 'not_found';
  end if;

  insert into flowpilot.document_embeddings (document_id, workspace_id, content, embedding, model)
  values (p_document, v_workspace, p_content, p_embedding, p_model)
  on conflict (document_id) do update
     set content = excluded.content, embedding = excluded.embedding,
         model = excluded.model, created_at = now();
  return 'saved';
end;
$$;

-- ---------- Guardar la categoría que decide la persona ----------
-- Devuelve 'saved' | 'conflict' | 'not_found'. Vacío borra la categoría.
create function flowpilot.set_category(p_actor uuid, p_document uuid, p_category text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_doc      flowpilot.documents%rowtype;
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
begin
  if v_category is not null and char_length(v_category) > 60 then
    raise exception 'Categoría demasiado larga' using errcode = '22023';
  end if;

  select * into v_doc from flowpilot.documents d where d.id = p_document for update;
  if not found then
    return 'not_found';
  end if;
  if flowpilot.actor_role(p_actor, v_doc.workspace_id) is null then
    raise exception 'Sin permiso para categorizar' using errcode = '42501';
  end if;
  if v_doc.status not in ('revision', 'aprobado') then
    return 'conflict';
  end if;

  update flowpilot.documents d set category = v_category, updated_at = now() where d.id = p_document;
  perform flowpilot.audit_as(p_actor, v_doc.workspace_id, 'document.categorized', 'document', p_document::text,
                             jsonb_build_object('category', v_category));
  return 'saved';
end;
$$;

-- ---------- Proponer categoría: solo propuesta, nunca dato final ----------
-- Dos fuentes, por este orden:
--   1. 'proveedor': la categoría más frecuente del mismo número CHE entre lo ya aprobado (score 1).
--   2. 'similitud': vecinos más cercanos por distancia coseno (score = 1 - distancia), agrupados
--      por categoría para no repetirla. Solo documentos aprobados y con categoría del mismo espacio.
-- Nunca mezcla espacios. Sin embedding, solo da la fuente 'proveedor'.
create function flowpilot.suggest_category(p_actor uuid, p_document uuid, p_limit integer default 3)
returns table (category text, score numeric, source text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_doc       flowpilot.documents%rowtype;
  v_vat       text;
  v_embedding extensions.vector(384);
  v_left      integer := least(greatest(coalesce(p_limit, 3), 1), 20);
  v_top       text;
begin
  select * into v_doc from flowpilot.documents d where d.id = p_document;
  if not found then
    return;
  end if;
  if flowpilot.actor_role(p_actor, v_doc.workspace_id) is null then
    raise exception 'Sin permiso para ver sugerencias' using errcode = '42501';
  end if;

  v_vat := nullif(btrim(coalesce(coalesce(v_doc.reviewed, v_doc.extracted) -> 'supplier_vat_id' ->> 'value', '')), '');
  select e.embedding into v_embedding from flowpilot.document_embeddings e where e.document_id = p_document;

  -- Fuente 1: histórico del mismo proveedor.
  if v_vat is not null then
    select d.category into v_top
      from flowpilot.documents d
     where d.workspace_id = v_doc.workspace_id and d.id <> v_doc.id
       and d.status = 'aprobado' and d.category is not null
       and nullif(btrim(coalesce(coalesce(d.reviewed, d.extracted) -> 'supplier_vat_id' ->> 'value', '')), '') = v_vat
     group by d.category
     order by count(*) desc, d.category
     limit 1;
    if v_top is not null then
      return query select v_top, 1::numeric, 'proveedor'::text;
      v_left := v_left - 1;
    end if;
  end if;

  -- Fuente 2: similitud. El subconsulta ordenada por distancia es la forma que aprovecha el índice HNSW.
  if v_embedding is null or v_left <= 0 then
    return;
  end if;

  return query
    select x.cat, max(x.sim), 'similitud'::text
      from (
        select d.category as cat,
               round((1 - (e.embedding operator(extensions.<=>) v_embedding))::numeric, 4) as sim
          from flowpilot.document_embeddings e
          join flowpilot.documents d on d.id = e.document_id
         where e.workspace_id = v_doc.workspace_id and d.id <> v_doc.id
           and d.status = 'aprobado' and d.category is not null
           and (v_top is null or d.category <> v_top)
         order by e.embedding operator(extensions.<=>) v_embedding
         limit greatest(v_left * 10, 50)
      ) x
     group by x.cat
     order by max(x.sim) desc, x.cat
     limit v_left;
end;
$$;

-- ---------- Privilegios ----------
revoke all on flowpilot.document_embeddings from public, anon, authenticated;
grant select on flowpilot.document_embeddings to authenticated;

revoke all on function flowpilot.save_embedding(uuid, text, extensions.vector, text) from public, anon, authenticated;
revoke all on function flowpilot.set_category(uuid, uuid, text)                      from public, anon, authenticated;
revoke all on function flowpilot.suggest_category(uuid, uuid, integer)               from public, anon, authenticated;
grant execute on function flowpilot.save_embedding(uuid, text, extensions.vector, text) to service_role;
grant execute on function flowpilot.set_category(uuid, uuid, text)                      to service_role;
grant execute on function flowpilot.suggest_category(uuid, uuid, integer)               to service_role;

-- ------------------------------------------------------------
-- Rollback (manual, revisar antes; borra los vectores y las categorías guardadas):
--   drop function flowpilot.suggest_category(uuid, uuid, integer), flowpilot.set_category(uuid, uuid, text),
--     flowpilot.save_embedding(uuid, text, extensions.vector, text);
--   drop table flowpilot.document_embeddings;
--   alter table flowpilot.documents drop column category;
--   (la extensión `vector` no se toca: es del schema `extensions` y la comparten otras apps)
-- ------------------------------------------------------------
