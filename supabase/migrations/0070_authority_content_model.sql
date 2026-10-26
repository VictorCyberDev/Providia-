-- M20 Authority Compiler: content model extensions. BUILDS ON the M18 growth_content_* tables; it adds no parallel content store.
--
-- A public Providia asset is a canonical (entity_key, topic_key) page whose versions carry structured utility blocks, the claims
-- made in its text (each with traces to fact refs) and the fact refs themselves with the fingerprint of the fact AT COMPILE TIME.
-- When the live fact's fingerprint differs from the stored one, the asset is stale (authority_stale_assets).
--
-- authority_persist_asset is the only writer of these rows for compiled assets. It refuses a version without fact refs, without
-- blocks, with an untraced claim, or without a grounding source. The TypeScript validators (src/domain/authority) run first; this
-- is the database backstop, so a bug in the compiler cannot publish an unsourced claim.
--
-- Rollback: drop function authority_persist_asset, authority_stale_assets; drop tables authority_compile_runs, authority_fact_refs;
-- drop the added columns; restore the original check constraints of growth_content_assets_kind_check and
-- growth_content_sources_source_type_check.

alter table public.growth_content_assets drop constraint growth_content_assets_kind_check;
alter table public.growth_content_assets add constraint growth_content_assets_kind_check
  check (kind in ('guide', 'explainer', 'checklist', 'post', 'newsletter', 'landing', 'tool_page', 'other', 'edition', 'newsroom_item'));
alter table public.growth_content_assets
  add column entity_key text check (entity_key is null or length(entity_key) between 1 and 200),
  add column topic_key text check (topic_key is null or topic_key ~ '^[a-z0-9][a-z0-9_.-]{0,79}$'),
  add column franchise text check (franchise is null or franchise ~ '^[a-z][a-z_]{1,39}$'),
  add column edition_date date;
-- One active canonical asset per (entity, topic): the planner updates it instead of creating a second page.
create unique index authority_canonical_asset on public.growth_content_assets (entity_key, topic_key)
  where entity_key is not null and topic_key is not null and status = 'active';
create index growth_content_assets_edition on public.growth_content_assets (edition_date, franchise) where edition_date is not null;

alter table public.growth_content_sources drop constraint growth_content_sources_source_type_check;
alter table public.growth_content_sources add constraint growth_content_sources_source_type_check
  check (source_type in ('opportunity_cycle', 'official_url', 'growth_signal', 'internal_page', 'other', 'verified_fact', 'change_event', 'career_framework'));

alter table public.growth_content_versions
  add column blocks jsonb check (blocks is null or jsonb_typeof(blocks) = 'array'),
  add column claims jsonb check (claims is null or jsonb_typeof(claims) = 'array'),
  add column fact_refs jsonb check (fact_refs is null or jsonb_typeof(fact_refs) = 'array'),
  add column content_hash text check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$'),
  add column compiler text;
create index growth_content_versions_hash on public.growth_content_versions (asset_id, content_hash) where content_hash is not null;

-- Fact refs a version rests on, with the fingerprint each fact had when the version was compiled.
create table public.authority_fact_refs (
  version_id uuid not null references public.growth_content_versions (id),
  ref text not null check (length(ref) between 1 and 300),
  kind text not null check (kind in ('opportunity_fact', 'change_event', 'career_framework', 'course', 'path', 'simulation', 'demand_object', 'authority_asset')),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{16,64}$'),
  checked_at date,
  primary key (version_id, ref)
);
create index authority_fact_refs_ref on public.authority_fact_refs (ref);

-- One row per compile run (idempotent by run_key), so a retried cron call reports instead of recompiling blindly.
create table public.authority_compile_runs (
  id uuid primary key default gen_random_uuid(),
  run_key text not null unique check (run_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  edition_date date not null,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  report jsonb not null default '{}'::jsonb check (jsonb_typeof(report) = 'object'),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.authority_fact_refs enable row level security;
alter table public.authority_compile_runs enable row level security;
revoke all on table public.authority_fact_refs, public.authority_compile_runs from public, anon, authenticated;
grant select, insert, update on table public.authority_fact_refs, public.authority_compile_runs to service_role;

create or replace function public.authority_persist_asset(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_slug text := p->>'slug'; v_kind text := p->>'kind'; v_hash text := p->>'content_hash';
  v_asset uuid; v_status text; v_latest record; v_ver int; v_vid uuid; v_publish boolean := coalesce((p->>'publish')::boolean, true);
  s jsonb; l jsonb; r jsonb; v_created boolean := false;
begin
  if v_slug is null or v_kind is null or p->>'title' is null or p->>'body' is null or v_hash is null then raise exception 'authority:missing_field' using errcode = 'P0001'; end if;
  if v_kind not in ('edition', 'newsroom_item', 'guide', 'explainer', 'checklist', 'tool_page', 'landing', 'post') then raise exception 'authority:bad_kind' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'blocks') is distinct from 'array' or jsonb_array_length(p->'blocks') = 0 then raise exception 'authority:no_blocks' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'fact_refs') is distinct from 'array' or jsonb_array_length(p->'fact_refs') = 0 then raise exception 'authority:no_fact_refs' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'claims') is distinct from 'array' then raise exception 'authority:no_claims' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p->'claims') c where jsonb_typeof(c->'traces') is distinct from 'array' or jsonb_array_length(c->'traces') = 0) then
    raise exception 'authority:untraced_claim' using errcode = 'P0001';
  end if;
  -- every trace must name a ref that the version declares
  if exists (select 1 from jsonb_array_elements(p->'claims') c, jsonb_array_elements_text(c->'traces') t
             where not exists (select 1 from jsonb_array_elements(p->'fact_refs') f where f->>'ref' = t)) then
    raise exception 'authority:trace_to_unknown_ref' using errcode = 'P0001';
  end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p->'sources', '[]'::jsonb)) x where x->>'source_type' in ('opportunity_cycle', 'official_url', 'internal_page')) then
    raise exception 'authority:unsourced_content' using errcode = 'P0001';
  end if;

  insert into growth_content_assets (slug, kind, title, audience, entity_key, topic_key, franchise, edition_date)
  values (v_slug, v_kind, p->>'title', coalesce(p->>'audience', 'public'), p->>'entity_key', p->>'topic_key', p->>'franchise', nullif(p->>'edition_date', '')::date)
  on conflict (slug) do nothing returning id into v_asset;
  if v_asset is not null then v_created := true; end if;
  select id, status into v_asset, v_status from growth_content_assets where slug = v_slug for update;
  if v_status = 'retired' then raise exception 'authority:asset_retired' using errcode = 'P0001'; end if;

  select id, version, content_hash into v_latest from growth_content_versions where asset_id = v_asset order by version desc limit 1;
  if v_latest.id is not null and v_latest.content_hash = v_hash then
    return jsonb_build_object('action', 'noop', 'assetId', v_asset, 'versionId', v_latest.id, 'version', v_latest.version);
  end if;
  v_ver := coalesce(v_latest.version, 0) + 1;
  update growth_content_assets set title = p->>'title' where id = v_asset;
  insert into growth_content_versions (asset_id, version, status, title, summary, body, blocks, claims, fact_refs, content_hash, compiler, approved_at, approved_by)
  values (v_asset, v_ver, case when v_publish then 'published' else 'approved' end, p->>'title', p->>'summary', p->>'body', p->'blocks', p->'claims', p->'fact_refs', v_hash,
          coalesce(p->>'compiler', 'authority'), now(), 'authority-compiler')
  returning id into v_vid;
  if v_publish then
    update growth_content_versions set status = 'retired' where asset_id = v_asset and id <> v_vid and status in ('published', 'approved');
  end if;
  for s in select * from jsonb_array_elements(p->'sources') loop
    insert into growth_content_sources (version_id, source_type, ref, url, note) values (v_vid, s->>'source_type', s->>'ref', nullif(s->>'url', ''), s->>'note') on conflict do nothing;
  end loop;
  for r in select * from jsonb_array_elements(p->'fact_refs') loop
    insert into authority_fact_refs (version_id, ref, kind, fingerprint, checked_at)
    values (v_vid, r->>'ref', r->>'kind', r->>'fingerprint', nullif(r->>'checked_at', '')::date) on conflict do nothing;
  end loop;
  for l in select * from jsonb_array_elements(coalesce(p->'links', '[]'::jsonb)) loop
    insert into growth_internal_links (from_asset_id, to_path, anchor_text, rel_kind)
    values (v_asset, l->>'path', l->>'anchor', coalesce(l->>'rel', 'related'))
    on conflict (from_asset_id, to_path) do update set anchor_text = excluded.anchor_text, rel_kind = excluded.rel_kind;
  end loop;
  return jsonb_build_object('action', case when v_created or v_latest.id is null then 'created' else 'updated' end, 'assetId', v_asset, 'versionId', v_vid, 'version', v_ver);
end $$;

-- Assets whose published version rests on a fact whose current fingerprint differs (or whose fact no longer exists).
-- p_current is a jsonb object {ref: fingerprint}. A ref missing from it counts as "fact gone", which also makes the asset stale.
create or replace function public.authority_stale_assets(p_current jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', q.slug, 'versionId', q.vid, 'changedRefs', q.changed, 'missingRefs', q.missing) order by q.slug), '[]'::jsonb)
  from (
    select a.slug, v.id as vid,
      coalesce(jsonb_agg(f.ref order by f.ref) filter (where p_current ? f.ref and p_current->>f.ref <> f.fingerprint), '[]'::jsonb) as changed,
      coalesce(jsonb_agg(f.ref order by f.ref) filter (where not (p_current ? f.ref)), '[]'::jsonb) as missing
    from growth_content_assets a
    join growth_content_versions v on v.asset_id = a.id and v.status = 'published'
    join authority_fact_refs f on f.version_id = v.id
    where a.status = 'active'
    group by a.slug, v.id
    having bool_or(not (p_current ? f.ref) or p_current->>f.ref <> f.fingerprint)
  ) q
$$;

revoke all on function public.authority_persist_asset(jsonb), public.authority_stale_assets(jsonb) from public, anon, authenticated;
grant execute on function public.authority_persist_asset(jsonb), public.authority_stale_assets(jsonb) to service_role;
