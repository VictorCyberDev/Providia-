-- ===== 0070_authority_content_model =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000024', '0070_authority_content_model') on conflict do nothing;
commit;

-- ===== 0071_today_editions =====
begin;
-- M21 Providia Today: one row per compiled edition (date x format), pointing at the content asset/version that holds it.
-- The edition's text lives in growth_content_versions (blocks, claims, fact refs). This table is the archive index:
-- "which asset is the edition for 2026-10-25" and "did that day have any news". Nothing personal is ever stored here:
-- personalised editions are compiled per request from the signed-in user's own state and are never persisted.
-- Rollback: drop function today_record_edition; drop table today_editions.

create table public.today_editions (
  id uuid primary key default gen_random_uuid(),
  edition_date date not null,
  format text not null default 'providia_today' check (format in ('providia_today')),
  asset_id uuid not null references public.growth_content_assets (id),
  version_id uuid not null references public.growth_content_versions (id),
  no_news boolean not null,
  item_count int not null check (item_count >= 0),
  section_counts jsonb not null default '{}'::jsonb check (jsonb_typeof(section_counts) = 'object'),
  compiled_at timestamptz not null default now(),
  unique (edition_date, format),
  check (not no_news or item_count = 0)
);
create index today_editions_asset on public.today_editions (asset_id);
create index today_editions_version on public.today_editions (version_id);

alter table public.today_editions enable row level security;
revoke all on table public.today_editions from public, anon, authenticated;
grant select, insert, update on table public.today_editions to service_role;

-- Idempotent: the same (date, format) updates the pointer to the latest version, never adds a second edition.
create or replace function public.today_record_edition(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if p->>'edition_date' is null or p->>'asset_id' is null or p->>'version_id' is null or p->>'no_news' is null then raise exception 'today:missing_field' using errcode = 'P0001'; end if;
  if not exists (select 1 from growth_content_versions where id = (p->>'version_id')::uuid and asset_id = (p->>'asset_id')::uuid and status in ('approved', 'published')) then
    raise exception 'today:version_not_approved' using errcode = 'P0001';
  end if;
  insert into today_editions (edition_date, format, asset_id, version_id, no_news, item_count, section_counts)
  values ((p->>'edition_date')::date, coalesce(p->>'format', 'providia_today'), (p->>'asset_id')::uuid, (p->>'version_id')::uuid, (p->>'no_news')::boolean,
          coalesce((p->>'item_count')::int, 0), coalesce(p->'section_counts', '{}'::jsonb))
  on conflict (edition_date, format) do update set asset_id = excluded.asset_id, version_id = excluded.version_id, no_news = excluded.no_news,
    item_count = excluded.item_count, section_counts = excluded.section_counts, compiled_at = now()
  returning id into v_id;
  return jsonb_build_object('editionId', v_id);
end $$;
revoke all on function public.today_record_edition(jsonb) from public, anon, authenticated;
grant execute on function public.today_record_edition(jsonb) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000025', '0071_today_editions') on conflict do nothing;
commit;

-- ===== 0072_distribution_core =====
begin;
-- M22 Distribution Compiler: extends growth_distribution_jobs / growth_distribution_results (M18) additively.
--
-- Job lifecycle for jobs with worker_kind = 'authority' (jobs created by the M18 operator verbs keep worker_kind = 'operator' and
-- the old statuses, and are never touched by the distribution worker):
--   scheduled -> claimed -> sent | exported | skipped
--                        -> retry_wait (retryable failure, bounded by max_attempts, exponential backoff) -> claimed ...
--                        -> dead_letter (retries exhausted or permanent failure)
--   claimed with an expired lease -> indeterminate (the worker died; whether it sent is unknown, so it is NEVER retried automatically)
--   'sent' means a provider accepted it. 'exported' means a ready-to-send payload was produced and nothing was sent.
-- Idempotency: idempotency_key = sha256(version | channel | segment | slot), unique. Per-recipient fan-out (email) is guarded by
-- distribution_deliveries, so a retried job never sends to the same recipient twice.
-- Rollback: drop table distribution_deliveries; drop the added columns/indexes; restore the original check constraints and the
-- original unique constraint on growth_distribution_jobs; drop functions in 0073.

alter table public.growth_distribution_jobs drop constraint growth_distribution_jobs_channel_check;
alter table public.growth_distribution_jobs add constraint growth_distribution_jobs_channel_check
  check (channel in ('web', 'x', 'linkedin', 'whatsapp', 'telegram', 'email_newsletter', 'partner', 'other', 'email', 'social'));
alter table public.growth_distribution_jobs drop constraint growth_distribution_jobs_status_check;
alter table public.growth_distribution_jobs add constraint growth_distribution_jobs_status_check
  check (status in ('queued', 'claimed', 'sent', 'failed', 'cancelled', 'scheduled', 'retry_wait', 'exported', 'skipped', 'dead_letter', 'indeterminate'));

alter table public.growth_distribution_jobs
  add column worker_kind text not null default 'operator' check (worker_kind in ('operator', 'authority')),
  add column audience_segment text not null default 'all' check (audience_segment ~ '^[a-z0-9][a-z0-9_.-]{0,59}$'),
  add column schedule_slot text not null default '' check (length(schedule_slot) <= 40),
  add column idempotency_key text check (idempotency_key is null or idempotency_key ~ '^[0-9a-f]{64}$'),
  add column max_attempts int not null default 5 check (max_attempts between 1 and 10),
  add column next_attempt_at timestamptz,
  add column claimed_by text,
  add column claimed_at timestamptz,
  add column lease_until timestamptz,
  add column last_error text check (last_error is null or length(last_error) <= 1000),
  add column external_id text check (external_id is null or length(external_id) <= 300),
  add column publication_state text not null default 'unpublished' check (publication_state in ('unpublished', 'published', 'exported', 'not_applicable')),
  add column dead_lettered_at timestamptz,
  add check (status <> 'claimed' or (claimed_by is not null and lease_until is not null)),
  add check (status <> 'dead_letter' or dead_lettered_at is not null),
  add check (worker_kind <> 'authority' or (idempotency_key is not null and schedule_slot <> ''));
create unique index distribution_jobs_idempotency on public.growth_distribution_jobs (idempotency_key) where idempotency_key is not null;
create index distribution_jobs_claimable on public.growth_distribution_jobs (scheduled_for, id) where worker_kind = 'authority' and status in ('scheduled', 'retry_wait');
create index distribution_jobs_leases on public.growth_distribution_jobs (lease_until) where status = 'claimed';

-- Two segments (or two slots created in the same minute) may legitimately share a channel and scheduled_for, so the M18 uniqueness
-- gains the segment and the slot. Operator jobs keep audience_segment 'all' and schedule_slot '', so their behaviour is unchanged.
-- (growth_api_enqueue_distribution_job is re-created in 0073 with the matching ON CONFLICT target.)
alter table public.growth_distribution_jobs drop constraint growth_distribution_jobs_content_version_id_channel_schedul_key;
alter table public.growth_distribution_jobs add constraint growth_distribution_jobs_version_channel_when_segment_key
  unique (content_version_id, channel, scheduled_for, audience_segment, schedule_slot);

alter table public.growth_distribution_results drop constraint growth_distribution_results_outcome_check;
alter table public.growth_distribution_results add constraint growth_distribution_results_outcome_check
  check (outcome in ('sent', 'failed', 'metrics', 'exported', 'skipped', 'retry'));
alter table public.growth_distribution_results add column attempt int check (attempt is null or attempt >= 1);
-- One terminal-or-retry record per attempt: a replayed completion cannot write a second 'sent'.
create unique index distribution_results_attempt on public.growth_distribution_results (job_id, attempt) where attempt is not null;

create table public.distribution_deliveries (
  job_id uuid not null references public.growth_distribution_jobs (id),
  recipient_ref text not null check (length(recipient_ref) between 1 and 120),
  state text not null check (state in ('reserved', 'sent', 'failed', 'skipped')),
  reason text check (reason is null or length(reason) <= 200),
  external_id text,
  updated_at timestamptz not null default now(),
  primary key (job_id, recipient_ref)
);

alter table public.distribution_deliveries enable row level security;
revoke all on table public.distribution_deliveries from public, anon, authenticated;
grant select, insert, update on table public.distribution_deliveries to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000026', '0072_distribution_core') on conflict do nothing;
commit;

-- ===== 0073_distribution_functions =====
begin;
-- M22 Distribution Compiler: queue functions. All SECURITY DEFINER, pinned search_path, EXECUTE for service_role only.
-- Concurrency: distribution_claim selects due jobs FOR UPDATE SKIP LOCKED, so two workers never claim the same job.
-- Never double-send: the idempotency key is unique, a claim is owned by one worker (completion checks the owner), a worker that
-- dies mid-send leaves a lease that expires into 'indeterminate' (never auto-retried), and per-recipient sends are reserved first.
-- Rollback: drop the functions below and restore growth_api_enqueue_distribution_job from 0069.

-- sha256(version | channel | segment | slot). The TypeScript twin (src/domain/distribution/idempotency.ts) must give identical output;
-- both are pinned to the same test vector.
create or replace function public.distribution_idempotency_key(p_version uuid, p_channel text, p_segment text, p_slot text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(p_version::text || '|' || p_channel || '|' || p_segment || '|' || p_slot, 'UTF8')), 'hex')
$$;

-- Exponential backoff, bounded: 60s, 120s, 240s ... capped at 6 hours. attempt is the number of the attempt that just failed (1-based).
create or replace function public.distribution_backoff_seconds(p_attempt int) returns int
language sql immutable set search_path = public, pg_temp as $$
  select least(60 * (2 ^ greatest(least(p_attempt, 20) - 1, 0))::int, 21600)
$$;

create or replace function public.distribution_enqueue(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ver uuid := (p->>'content_version_id')::uuid; v_channel text := p->>'channel'; v_segment text := coalesce(p->>'audience_segment', 'all');
  v_slot text := p->>'schedule_slot'; v_status text; v_key text; v_id uuid; v_created boolean := true; v_when timestamptz;
begin
  if v_ver is null or v_channel is null or v_slot is null then raise exception 'distribution:missing_field' using errcode = 'P0001'; end if;
  if v_channel not in ('web', 'email', 'whatsapp', 'telegram', 'social') then raise exception 'distribution:bad_channel' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p->'payload', '{}'::jsonb)) <> 'object' then raise exception 'distribution:bad_payload' using errcode = 'P0001'; end if;
  select status into v_status from growth_content_versions where id = v_ver;
  if v_status is null then raise exception 'distribution:not_found' using errcode = 'P0001'; end if;
  if v_status not in ('approved', 'published') then raise exception 'distribution:content_not_approved' using errcode = 'P0001'; end if;
  v_key := distribution_idempotency_key(v_ver, v_channel, v_segment, v_slot);
  v_when := coalesce((p->>'scheduled_for')::timestamptz, date_trunc('minute', now()));
  insert into growth_distribution_jobs (content_version_id, channel, status, scheduled_for, payload, worker_kind, audience_segment, schedule_slot, idempotency_key,
                                        max_attempts, publication_state)
  values (v_ver, v_channel, 'scheduled', v_when, coalesce(p->'payload', '{}'::jsonb), 'authority', v_segment, v_slot, v_key,
          coalesce((p->>'max_attempts')::int, 5), 'unpublished')
  on conflict (idempotency_key) where idempotency_key is not null do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from growth_distribution_jobs where idempotency_key = v_key;
    v_created := false;
  end if;
  return jsonb_build_object('jobId', v_id, 'created', v_created, 'idempotencyKey', v_key);
end $$;

-- Claim up to p_limit due jobs for one worker. Expired leases are first moved to 'indeterminate' (see 0072), never re-run.
create or replace function public.distribution_claim(p_worker text, p_limit int default 10, p_lease_seconds int default 300) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rows jsonb;
begin
  if p_worker is null or length(p_worker) not between 1 and 80 then raise exception 'distribution:bad_worker' using errcode = 'P0001'; end if;
  update growth_distribution_jobs
     set status = 'indeterminate', last_error = 'lease expired while claimed: the delivery outcome is unknown, so it is not retried automatically', updated_at = now(),
         claimed_by = null, lease_until = null
   where worker_kind = 'authority' and status = 'claimed' and lease_until < now();
  with due as (
    select id from growth_distribution_jobs
     where worker_kind = 'authority' and status in ('scheduled', 'retry_wait') and scheduled_for <= now() and coalesce(next_attempt_at, scheduled_for) <= now()
     order by scheduled_for, id
     limit greatest(least(coalesce(p_limit, 10), 100), 1)
     for update skip locked
  ), upd as (
    update growth_distribution_jobs j
       set status = 'claimed', claimed_by = p_worker, claimed_at = now(), lease_until = now() + make_interval(secs => greatest(least(coalesce(p_lease_seconds, 300), 3600), 30)),
           attempts = j.attempts + 1, updated_at = now()
      from due where j.id = due.id
    returning j.id, j.content_version_id, j.channel, j.audience_segment, j.schedule_slot, j.payload, j.attempts, j.max_attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'contentVersionId', content_version_id, 'channel', channel, 'audienceSegment', audience_segment,
                                               'scheduleSlot', schedule_slot, 'payload', payload, 'attempt', attempts, 'maxAttempts', max_attempts) order by id), '[]'::jsonb)
    into v_rows from upd;
  return v_rows;
end $$;

-- A worker completes only a job it still owns. outcome: sent (a provider accepted it), exported (payload produced, nothing sent), skipped.
create or replace function public.distribution_complete(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_job uuid := (p->>'job_id')::uuid; v_out text := p->>'outcome'; j record;
begin
  if v_out not in ('sent', 'exported', 'skipped') then raise exception 'distribution:bad_outcome' using errcode = 'P0001'; end if;
  select * into j from growth_distribution_jobs where id = v_job and worker_kind = 'authority' for update;
  if j.id is null then raise exception 'distribution:not_found' using errcode = 'P0001'; end if;
  if j.status <> 'claimed' or j.claimed_by is distinct from p->>'worker' then raise exception 'distribution:not_claimed' using errcode = 'P0001'; end if;
  insert into growth_distribution_results (job_id, outcome, external_ref, metrics, error, attempt)
  values (v_job, v_out, nullif(p->>'external_id', ''), coalesce(p->'metrics', '{}'::jsonb), null, j.attempts);
  update growth_distribution_jobs
     set status = v_out, external_id = nullif(p->>'external_id', ''), last_error = null, claimed_by = null, lease_until = null, updated_at = now(),
         publication_state = case v_out when 'sent' then 'published' when 'exported' then 'exported' else 'not_applicable' end
   where id = v_job;
  return jsonb_build_object('jobId', v_job, 'status', v_out, 'attempt', j.attempts);
end $$;

-- A failed attempt. Retryable failures wait for the backoff and go again until max_attempts; everything else is dead-lettered.
create or replace function public.distribution_fail(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_job uuid := (p->>'job_id')::uuid; j record; v_retry boolean; v_wait int; v_err text := left(coalesce(p->>'error', 'unknown error'), 1000);
begin
  select * into j from growth_distribution_jobs where id = v_job and worker_kind = 'authority' for update;
  if j.id is null then raise exception 'distribution:not_found' using errcode = 'P0001'; end if;
  if j.status <> 'claimed' or j.claimed_by is distinct from p->>'worker' then raise exception 'distribution:not_claimed' using errcode = 'P0001'; end if;
  v_retry := coalesce((p->>'retryable')::boolean, false) and j.attempts < j.max_attempts;
  insert into growth_distribution_results (job_id, outcome, metrics, error, attempt)
  values (v_job, case when v_retry then 'retry' else 'failed' end, jsonb_build_object('retryable', coalesce((p->>'retryable')::boolean, false)), v_err, j.attempts);
  if v_retry then
    v_wait := distribution_backoff_seconds(j.attempts);
    update growth_distribution_jobs set status = 'retry_wait', next_attempt_at = now() + make_interval(secs => v_wait), last_error = v_err,
           claimed_by = null, lease_until = null, updated_at = now() where id = v_job;
    return jsonb_build_object('jobId', v_job, 'status', 'retry_wait', 'attempt', j.attempts, 'retryInSeconds', v_wait);
  end if;
  update growth_distribution_jobs set status = 'dead_letter', dead_lettered_at = now(), last_error = v_err, claimed_by = null, lease_until = null, updated_at = now() where id = v_job;
  return jsonb_build_object('jobId', v_job, 'status', 'dead_letter', 'attempt', j.attempts);
end $$;

-- Per-recipient guard for fan-out channels. True = this caller may send to this recipient now. False = already reserved/sent/skipped:
-- do not send. A previously FAILED delivery (the provider said no) may be reserved again.
create or replace function public.distribution_reserve_delivery(p_job uuid, p_recipient text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  insert into distribution_deliveries (job_id, recipient_ref, state) values (p_job, p_recipient, 'reserved') on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then return true; end if;
  update distribution_deliveries set state = 'reserved', updated_at = now(), reason = null where job_id = p_job and recipient_ref = p_recipient and state = 'failed';
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function public.distribution_mark_delivery(p_job uuid, p_recipient text, p_state text, p_reason text default null, p_external text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_state not in ('sent', 'failed', 'skipped') then raise exception 'distribution:bad_state' using errcode = 'P0001'; end if;
  insert into distribution_deliveries (job_id, recipient_ref, state, reason, external_id) values (p_job, p_recipient, p_state, left(p_reason, 200), p_external)
  on conflict (job_id, recipient_ref) do update set state = excluded.state, reason = excluded.reason, external_id = excluded.external_id, updated_at = now();
end $$;

-- Operator action: put a dead-lettered or indeterminate job back in the queue ONLY after a human has checked what really happened.
create or replace function public.distribution_requeue(p_job uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_reason is null or length(trim(p_reason)) < 5 then raise exception 'distribution:reason_required' using errcode = 'P0001'; end if;
  update growth_distribution_jobs set status = 'retry_wait', attempts = 0, next_attempt_at = now(), dead_lettered_at = null, last_error = left('requeued: ' || p_reason, 1000), updated_at = now()
   where id = p_job and worker_kind = 'authority' and status in ('dead_letter', 'indeterminate');
  get diagnostics n = row_count;
  return jsonb_build_object('requeued', n = 1);
end $$;

create or replace function public.distribution_status_report() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(channel || ':' || status, n), '{}'::jsonb)
    from (select channel, status, count(*) n from growth_distribution_jobs where worker_kind = 'authority' group by channel, status) q
$$;

-- The M18 operator verb, re-created with the ON CONFLICT target that matches the widened unique constraint (0072).
-- Behaviour for operator jobs is unchanged (audience_segment defaults to 'all'); ownership stays with growth_owner.
create or replace function public.growth_api_enqueue_distribution_job(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_ver uuid := (growth_need(p, 'content_version_id'))::uuid; v_status text; v_id uuid; v_when timestamptz; v_resp jsonb; v_created boolean := true;
begin
  v_prev := growth_idem_check('enqueue_distribution_job', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'channel');
  select status into v_status from growth_content_versions where id = v_ver;
  if v_status is null then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  if v_status not in ('approved', 'published') then raise exception 'growth:content_not_approved' using errcode = 'P0001'; end if;
  v_when := coalesce((p->>'scheduled_for')::timestamptz, date_trunc('minute', now()));
  insert into growth_distribution_jobs (content_version_id, channel, scheduled_for, payload, decision_id)
  values (v_ver, p->>'channel', v_when, coalesce(p->'payload', '{}'::jsonb), nullif(p->>'decision_id', '')::uuid)
  on conflict (content_version_id, channel, scheduled_for, audience_segment, schedule_slot) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from growth_distribution_jobs where content_version_id = v_ver and channel = p->>'channel' and scheduled_for = v_when and audience_segment = 'all' and schedule_slot = '';
    v_created := false;
  end if;
  v_resp := jsonb_build_object('jobId', v_id, 'created', v_created);
  return growth_idem_store('enqueue_distribution_job', p_key, v_hash, v_resp);
end $$;

revoke all on function public.distribution_idempotency_key(uuid, text, text, text), public.distribution_backoff_seconds(int), public.distribution_enqueue(jsonb),
  public.distribution_claim(text, int, int), public.distribution_complete(jsonb), public.distribution_fail(jsonb), public.distribution_reserve_delivery(uuid, text),
  public.distribution_mark_delivery(uuid, text, text, text, text), public.distribution_requeue(uuid, text), public.distribution_status_report() from public, anon, authenticated;
grant execute on function public.distribution_idempotency_key(uuid, text, text, text), public.distribution_backoff_seconds(int), public.distribution_enqueue(jsonb),
  public.distribution_claim(text, int, int), public.distribution_complete(jsonb), public.distribution_fail(jsonb), public.distribution_reserve_delivery(uuid, text),
  public.distribution_mark_delivery(uuid, text, text, text, text), public.distribution_requeue(uuid, text), public.distribution_status_report() to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000027', '0073_distribution_functions') on conflict do nothing;
commit;

-- ===== 0074_cron_authority =====
begin;
-- 0074_cron_authority: schedules for the authority / today / distribution jobs. Additive. Runs from the database (pg_cron +
-- private.call_collector, which posts to /api/cron/<job> with the vault CRON_SECRET); nothing depends on GitHub Actions.
--   authority-compile:    compile and publish the day's Providia Today edition and newsroom items (idempotent)
--   authority-distribute: claim due distribution jobs and deliver them (idempotent; claim uses SKIP LOCKED)
--   authority-freshness:  report assets whose underlying facts changed (stale / needs update)
-- Rollback: select cron.unschedule('authority-compile'); select cron.unschedule('authority-distribute'); select cron.unschedule('authority-freshness');
select cron.schedule('authority-compile', '25 5 * * *', $$select private.call_collector('authority/compile')$$);
select cron.schedule('authority-distribute', '*/15 * * * *', $$select private.call_collector('authority/distribute')$$);
select cron.schedule('authority-freshness', '45 5 * * *', $$select private.call_collector('authority/freshness')$$);

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000028', '0074_cron_authority') on conflict do nothing;
commit;

-- ===== 0075_referral_attribution =====
begin;
-- M23 referral flywheel: attribution that survives invite -> signup -> activation -> outcome, first-party only.
--
-- Extends (never duplicates) the existing model: profiles.referral_code, public.referrals (0001), claim_referral (0002), the
-- additive referrals.source_channel / campaign columns (0067) and the aggregate growth_referral_events (0067).
--
-- What is new
--   referral_links           tracked links a member creates around a value moment (channel, campaign, optional ambassador).
--   referral_link_visits     ANONYMOUS per-link per-day counter. No visitor id, no IP, no user agent, no cookie id.
--   referral_attributions    one row per referred account: who invited, which link, which moment/channel/campaign, status.
--   referral_funnel_events   append-only ledger of the deterministic funnel events (signup, email_confirmed, behaviour,
--                            activated, outcome, held, released, rejected). One row per (referred, kind, detail).
--   referral_rewards         one row per referrer rewarded (idempotent, never before activation).
--   referral_attach / referral_evaluate / referral_record_network / referral_review / referral_link_create /
--   referral_link_visit      server-only functions (service_role). Clients cannot call them.
--
-- Definitions (mirrored in src/domain/partners/activation.ts, asserted equal by tests)
--   behaviours:  profile_completed, saved_opportunity, learning_started, application_started
--   activation:  email confirmed AND >= 2 distinct behaviours AND account at least referral_min_activation_age_hours old
--   outcomes:    application_submitted, course_completed. Recorded ONLY for users whose own settings have the
--                "anonImprove" consent switched on (user_state.state.consents.anonImprove.on = true).
--   reward:      granted only inside the activation path, when the referrer's ACTIVATED count reaches the private goal.
--                Confirming an email alone never rewards (this migration replaces confirm_referral to stop doing that).
--
-- Anti-abuse: self-referral impossible (check + resolver), velocity limit per referrer per 24 hours, one account per
-- (referrer, network) beyond referral_max_per_network is held, an account from the referrer's own trial network is held.
-- The network code is the keyed one-way code the trial flow already uses (src/lib/trial.ts), compared with
-- private.trial_claims. Held accounts are not counted and not rewarded until an admin releases them.
--
-- Privacy: nothing here stores an address, a fingerprint or a third-party id. Deleting an account cascades to its rows.
--
-- Rollback (in order): drop function public.referral_link_visit(text), public.referral_link_create(uuid,text,text,text),
--   public.referral_review(uuid,text,text), public.referral_record_network(uuid,text), public.referral_evaluate(uuid),
--   public.referral_reward_check(uuid), public.referral_attach(uuid,text), public.referral_emit(uuid,text,text),
--   public.referral_resolve(text); drop tables referral_rewards, referral_funnel_events, referral_attributions,
--   referral_link_visits, referral_links; delete the settings rows below; then restore confirm_referral (0001),
--   claim_referral (0002), handle_new_user (0001) and my_referral_progress (0001) from those files.

insert into private.settings (key, value) values
  ('referral_min_activation_age_hours', '24'::jsonb),
  ('referral_max_per_network', '2'::jsonb),
  ('referral_velocity_24h', '30'::jsonb),
  ('referral_link_cap', '60'::jsonb)
on conflict (key) do nothing;

create table public.referral_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{10}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  moment text not null default 'general' check (moment in ('general', 'eligibility_insight', 'readiness_diagnosis', 'learning_milestone', 'opportunity_discovery', 'application_milestone')),
  channel text not null default 'direct' check (channel ~ '^[a-z0-9_]{1,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,60}$'),
  ambassador_id uuid, -- foreign key added in 0077 once ambassadors exists
  share_id uuid,      -- foreign key added in 0076 once referral_shares exists
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index referral_links_owner on public.referral_links (owner_id);
create index referral_links_ambassador on public.referral_links (ambassador_id) where ambassador_id is not null;
create index referral_links_share on public.referral_links (share_id) where share_id is not null;
create unique index referral_links_tuple on public.referral_links (owner_id, moment, channel, campaign, coalesce(ambassador_id::text, ''), coalesce(share_id::text, '')) where revoked_at is null;

create table public.referral_link_visits (
  link_id uuid not null references public.referral_links (id) on delete cascade,
  day date not null,
  visits int not null default 0 check (visits >= 0),
  primary key (link_id, day)
);

create table public.referral_attributions (
  referred_id uuid primary key references public.profiles (id) on delete cascade,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  link_id uuid references public.referral_links (id) on delete set null,
  moment text not null default 'general',
  channel text not null default 'direct' check (channel ~ '^[a-z0-9_]{1,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,60}$'),
  ambassador_id uuid, -- foreign key added in 0077
  status text not null default 'pending' check (status in ('pending', 'held', 'activated', 'rejected')),
  reason text check (reason is null or reason ~ '^[a-z0-9_]{1,60}$'),
  network_hash text check (network_hash is null or length(network_hash) >= 32),
  signed_up_at timestamptz not null default now(),
  confirmed_at timestamptz,
  activated_at timestamptz,
  decided_by text,
  constraint referral_attributions_no_self check (referred_id <> referrer_id),
  constraint referral_attributions_activated_ts check (status <> 'activated' or activated_at is not null)
);
create index referral_attributions_referrer on public.referral_attributions (referrer_id, status);
create index referral_attributions_link on public.referral_attributions (link_id) where link_id is not null;
create index referral_attributions_ambassador on public.referral_attributions (ambassador_id) where ambassador_id is not null;
create index referral_attributions_network on public.referral_attributions (referrer_id, network_hash) where network_hash is not null;

create table public.referral_funnel_events (
  id bigint generated always as identity primary key,
  referred_id uuid not null references public.profiles (id) on delete cascade,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  link_id uuid references public.referral_links (id) on delete set null,
  ambassador_id uuid,
  moment text not null default 'general',
  channel text not null default 'direct',
  campaign text not null default '',
  kind text not null check (kind in ('signup', 'email_confirmed', 'behaviour', 'activated', 'outcome', 'held', 'released', 'rejected')),
  detail text not null default '' check (detail ~ '^[a-z0-9_:.-]{0,80}$'),
  occurred_at timestamptz not null default now(),
  unique (referred_id, kind, detail),
  -- the deterministic vocabulary: nothing else can be written
  constraint referral_funnel_events_vocab check (
    (kind = 'behaviour' and detail in ('profile_completed', 'saved_opportunity', 'learning_started', 'application_started'))
    or (kind = 'outcome' and detail in ('application_submitted', 'course_completed'))
    or (kind in ('held', 'released', 'rejected') and detail <> '')
    or (kind in ('signup', 'email_confirmed', 'activated') and detail = '')
  )
);
create index referral_funnel_events_referrer on public.referral_funnel_events (referrer_id, kind);
create index referral_funnel_events_link on public.referral_funnel_events (link_id) where link_id is not null;
create index referral_funnel_events_ambassador on public.referral_funnel_events (ambassador_id, kind) where ambassador_id is not null;

create table public.referral_rewards (
  referrer_id uuid primary key references public.profiles (id) on delete cascade,
  activated_count int not null check (activated_count >= 1),
  basis text not null default 'activated_goal' check (basis in ('activated_goal', 'legacy_confirmed')),
  granted_at timestamptz not null default now()
);

do $$
declare t text;
begin
  for t in select unnest(array['referral_links', 'referral_link_visits', 'referral_attributions', 'referral_funnel_events', 'referral_rewards']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;
-- A member may read their own link rows (so the invite page can list them). Nothing else is readable by a client, and no client can write.
grant select on public.referral_links to authenticated;
create policy "own referral links" on public.referral_links for select to authenticated using (auth.uid() = owner_id);

-- Legacy rewards: referrers already at the goal under the old confirm-only rule keep what they were given and cannot be paid twice.
insert into public.referral_rewards (referrer_id, activated_count, basis)
select referrer_id, count(*)::int, 'legacy_confirmed' from public.referrals where status = 'confirmed'
group by referrer_id having count(*) >= coalesce((select (value)::int from private.settings where key = 'referral_goal'), 200)
on conflict do nothing;

-- Existing referrals become attributions (status pending, channel from the 0067 columns). They activate through the same rules as new ones.
insert into public.referral_attributions (referred_id, referrer_id, channel, campaign, signed_up_at, confirmed_at)
select r.referred_id, r.referrer_id, coalesce(r.source_channel, 'direct'), coalesce(r.campaign, ''), r.created_at, r.confirmed_at
from public.referrals r where r.status <> 'rejected'
on conflict do nothing;

-- ───────────────────────── resolver and ledger helpers ─────────────────────────
-- A code is either a tracked link code (10 chars) or a member's own profile code (8 hex chars). Never yourself, never revoked.
create or replace function public.referral_resolve(p_code text) returns table (referrer uuid, link uuid)
language sql stable security definer set search_path = public as $$
  select referrer, link from (
    select l.owner_id as referrer, l.id as link, 0 as pri from public.referral_links l where l.code = lower(btrim(p_code)) and l.revoked_at is null
    union all
    select p.id, null::uuid, 1 from public.profiles p where p.referral_code = lower(btrim(p_code))
  ) c order by pri limit 1
$$;
revoke all on function public.referral_resolve(text) from public, anon, authenticated;
grant execute on function public.referral_resolve(text) to service_role;

create or replace function public.referral_emit(p_referred uuid, p_kind text, p_detail text default '') returns boolean
language plpgsql security definer set search_path = public as $$
declare a public.referral_attributions%rowtype; n int;
begin
  select * into a from public.referral_attributions where referred_id = p_referred;
  if not found then return false; end if;
  insert into public.referral_funnel_events (referred_id, referrer_id, link_id, ambassador_id, moment, channel, campaign, kind, detail)
  values (a.referred_id, a.referrer_id, a.link_id, a.ambassador_id, a.moment, a.channel, a.campaign, p_kind, coalesce(p_detail, ''))
  on conflict (referred_id, kind, detail) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.referral_emit(uuid, text, text) from public, anon, authenticated;
grant execute on function public.referral_emit(uuid, text, text) to service_role;

-- ───────────────────────── capture at sign-up ─────────────────────────
-- Internal. Creates the referrals row (the existing sign-up truth) and the attribution, applies the velocity limit.
create or replace function public.referral_attach(p_referred uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ref uuid; v_link uuid; l public.referral_links%rowtype;
  v_recent int; v_max int := coalesce((select (value)::int from private.settings where key = 'referral_velocity_24h'), 30);
  v_status text := 'pending'; v_reason text;
begin
  if p_referred is null or p_code is null then return; end if;
  select r.referrer, r.link into v_ref, v_link from public.referral_resolve(p_code) r;
  if v_ref is null or v_ref = p_referred then return; end if;
  insert into public.referrals (referrer_id, referred_id) values (v_ref, p_referred) on conflict do nothing;
  if not found then return; end if; -- this account already has an inviter: the first one wins
  update public.profiles set referred_by = v_ref where id = p_referred and referred_by is null;
  if v_link is not null then select * into l from public.referral_links where id = v_link; end if;
  select count(*) into v_recent from public.referral_attributions where referrer_id = v_ref and signed_up_at > now() - interval '24 hours';
  if v_recent >= v_max then v_status := 'held'; v_reason := 'velocity'; end if;
  insert into public.referral_attributions (referred_id, referrer_id, link_id, moment, channel, campaign, ambassador_id, status, reason)
  values (p_referred, v_ref, v_link, coalesce(l.moment, 'general'), coalesce(l.channel, 'direct'), coalesce(l.campaign, ''), l.ambassador_id, v_status, v_reason);
  update public.referrals set source_channel = coalesce(l.channel, 'direct'), campaign = nullif(coalesce(l.campaign, ''), '') where referred_id = p_referred;
  perform public.referral_emit(p_referred, 'signup');
  if v_status = 'held' then perform public.referral_emit(p_referred, 'held', v_reason); end if;
end $$;
revoke all on function public.referral_attach(uuid, text) from public, anon, authenticated;
grant execute on function public.referral_attach(uuid, text) to service_role;

-- New accounts: unchanged behaviour (profile, then inviter), except the inviter code may now be a tracked link code.
-- The attribution is best effort: it can never make sign-up fail, and it is all-or-nothing (a failure rolls back its own rows).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  if new.raw_user_meta_data ? 'ref' then
    begin
      perform public.referral_attach(new.id, new.raw_user_meta_data->>'ref');
    exception when others then
      raise warning 'referral_attach failed: %', sqlerrm;
    end;
  end if;
  if new.email_confirmed_at is not null then perform confirm_referral(new.id); end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Google sign-ups claim once, within an hour of creating the account, never yourself, only if no inviter is set yet.
create or replace function public.claim_referral(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_created timestamptz;
  v_confirmed timestamptz;
begin
  if v_me is null or p_code is null then return; end if;
  select created_at, email_confirmed_at into v_created, v_confirmed from auth.users where id = v_me;
  if v_created is null or v_created < now() - interval '1 hour' then return; end if;
  if exists (select 1 from profiles where id = v_me and referred_by is not null) then return; end if;
  if exists (select 1 from referrals where referred_id = v_me) then return; end if;
  begin
    perform public.referral_attach(v_me, p_code);
  exception when others then
    raise warning 'referral_attach failed: %', sqlerrm;
  end;
  if v_confirmed is not null then perform confirm_referral(v_me); end if;
end $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- ───────────────────────── confirm, activate, reward ─────────────────────────
-- Confirming an email records that fact. It no longer rewards anyone: rewards come only from activation.
create or replace function public.confirm_referral(p_referred uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_referrer uuid;
begin
  update referrals set status = 'confirmed', confirmed_at = now()
    where referred_id = p_referred and status = 'pending'
    returning referrer_id into v_referrer;
  if v_referrer is null then return; end if;
  update public.referral_attributions set confirmed_at = coalesce(confirmed_at, now()) where referred_id = p_referred;
  perform public.referral_emit(p_referred, 'email_confirmed');
end $$;
revoke all on function public.confirm_referral(uuid) from public, anon, authenticated;

create or replace function public.referral_reward_check(p_referrer uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_months int := (select (value)::int from private.settings where key = 'referral_reward_months');
  n int; got int;
begin
  select count(*) into n from public.referral_attributions where referrer_id = p_referrer and status = 'activated';
  if v_goal is null or n < v_goal then return false; end if;
  insert into public.referral_rewards (referrer_id, activated_count) values (p_referrer, n) on conflict do nothing;
  get diagnostics got = row_count;
  if got = 0 then return false; end if; -- already rewarded (also covers legacy rewards)
  update public.profiles set plan = 'plus', plus_source = 'referral',
    plus_until = greatest(coalesce(plus_until, now()), now()) + make_interval(months => v_months)
    where id = p_referrer;
  return true;
end $$;
revoke all on function public.referral_reward_check(uuid) from public, anon, authenticated;
grant execute on function public.referral_reward_check(uuid) to service_role;

-- The deterministic evaluation of ONE referred account. Idempotent: running it twice changes nothing the second time.
create or replace function public.referral_evaluate(p_referred uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.referral_attributions%rowtype;
  v_min_hours int := coalesce((select (value)::int from private.settings where key = 'referral_min_activation_age_hours'), 24);
  v_confirmed boolean; st jsonb; p public.profiles%rowtype;
  v_behaviours text[] := '{}'; v_activated boolean := false; v_rewarded boolean := false; v_outcomes text[] := '{}';
  v_consent boolean; n int;
begin
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then return jsonb_build_object('status', 'unattributed'); end if;
  if a.status = 'rejected' then return jsonb_build_object('status', 'rejected'); end if;
  select (email_confirmed_at is not null) into v_confirmed from auth.users where id = p_referred;
  if not coalesce(v_confirmed, false) then return jsonb_build_object('status', a.status, 'confirmed', false, 'behaviours', '[]'::jsonb); end if;
  if a.confirmed_at is null then
    update public.referral_attributions set confirmed_at = now() where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'email_confirmed');
  end if;

  select * into p from public.profiles where id = p_referred;
  select state into st from public.user_state where user_id = p_referred;
  st := coalesce(st, '{}'::jsonb);
  if coalesce(p.country, '') <> '' and p.level is not null then v_behaviours := array_append(v_behaviours, 'profile_completed'); end if;
  if jsonb_typeof(st->'saved') = 'array' and jsonb_array_length(st->'saved') >= 1 then v_behaviours := array_append(v_behaviours, 'saved_opportunity'); end if;
  if jsonb_typeof(st->'applications') = 'array' and exists (select 1 from jsonb_array_elements(st->'applications') x where x->>'status' in ('in-progress', 'submitted', 'decision')) then
    v_behaviours := array_append(v_behaviours, 'application_started');
  end if;
  if to_regclass('public.learn_enrollments') is not null then
    execute 'select count(*) from public.learn_enrollments where user_id = $1' into n using p_referred;
    if n >= 1 then v_behaviours := array_append(v_behaviours, 'learning_started'); end if;
  end if;
  perform public.referral_emit(p_referred, 'behaviour', b) from unnest(v_behaviours) b;

  if a.status = 'pending' and cardinality(v_behaviours) >= 2 and a.signed_up_at <= now() - make_interval(hours => v_min_hours) then
    update public.referral_attributions set status = 'activated', activated_at = now() where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'activated');
    v_activated := true;
    v_rewarded := public.referral_reward_check(a.referrer_id);
  end if;

  -- Outcomes: only for activated accounts, only with the member's own consent to anonymous improvement, only counted in aggregate.
  if a.status = 'activated' or v_activated then
    v_consent := coalesce((st->'consents'->'anonImprove'->>'on')::boolean, false);
    if v_consent then
      if jsonb_typeof(st->'applications') = 'array' and exists (select 1 from jsonb_array_elements(st->'applications') x where x->>'status' in ('submitted', 'decision')) then
        if public.referral_emit(p_referred, 'outcome', 'application_submitted') then v_outcomes := array_append(v_outcomes, 'application_submitted'); end if;
      end if;
      if to_regclass('public.learn_course_completions') is not null then
        execute 'select count(*) from public.learn_course_completions where user_id = $1' into n using p_referred;
        if n >= 1 and public.referral_emit(p_referred, 'outcome', 'course_completed') then v_outcomes := array_append(v_outcomes, 'course_completed'); end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('status', (select status from public.referral_attributions where referred_id = p_referred), 'confirmed', true,
    'behaviours', to_jsonb(v_behaviours), 'activatedNow', v_activated, 'rewardedNow', v_rewarded, 'outcomesRecorded', to_jsonb(v_outcomes));
end $$;
revoke all on function public.referral_evaluate(uuid) from public, anon, authenticated;
grant execute on function public.referral_evaluate(uuid) to service_role;

-- Referred accounts whose evaluation may have changed (cheap candidate list for the scheduled job).
create or replace function public.referral_evaluation_candidates(p_limit int default 500) returns setof uuid
language sql stable security definer set search_path = public as $$
  select referred_id from public.referral_attributions where status in ('pending', 'activated') order by signed_up_at desc limit least(greatest(p_limit, 1), 2000)
$$;
revoke all on function public.referral_evaluation_candidates(int) from public, anon, authenticated;
grant execute on function public.referral_evaluation_candidates(int) to service_role;

-- ───────────────────────── anti-abuse: network ─────────────────────────
-- Called by the server with the keyed one-way network code (same construction as the trial: HMAC of the IPv4 / IPv6 /64).
create or replace function public.referral_record_network(p_referred uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.referral_attributions%rowtype;
  v_cap int := coalesce((select (value)::int from private.settings where key = 'referral_max_per_network'), 2);
  v_reason text; n int;
begin
  if p_hash is null or length(p_hash) < 32 then return jsonb_build_object('recorded', false, 'reason', 'no_network'); end if;
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then return jsonb_build_object('recorded', false, 'reason', 'unattributed'); end if;
  if a.network_hash is not null then return jsonb_build_object('recorded', false, 'reason', 'already_recorded'); end if;
  -- Only near sign-up: later requests say nothing about where the account was made.
  if a.signed_up_at < now() - interval '24 hours' then return jsonb_build_object('recorded', false, 'reason', 'too_late'); end if;
  update public.referral_attributions set network_hash = p_hash where referred_id = p_referred;
  if a.status = 'pending' then
    if exists (select 1 from private.trial_claims tc where tc.user_id = a.referrer_id and tc.ip_hash = p_hash) then
      v_reason := 'same_network_as_referrer';
    else
      select count(*) into n from public.referral_attributions x
        where x.referrer_id = a.referrer_id and x.network_hash = p_hash and x.referred_id <> a.referred_id and x.status in ('pending', 'activated');
      if n >= v_cap then v_reason := 'network_cap'; end if;
    end if;
    if v_reason is not null then
      update public.referral_attributions set status = 'held', reason = v_reason where referred_id = p_referred;
      perform public.referral_emit(p_referred, 'held', v_reason);
    end if;
  end if;
  return jsonb_build_object('recorded', true, 'held', v_reason is not null, 'reason', v_reason);
end $$;
revoke all on function public.referral_record_network(uuid, text) from public, anon, authenticated;
grant execute on function public.referral_record_network(uuid, text) to service_role;

-- Human review of a held (or pending) account. Release returns it to pending (it still has to activate); reject is final.
create or replace function public.referral_review(p_referred uuid, p_decision text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.referral_attributions%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p_decision = 'release' then
    if a.status <> 'held' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
    update public.referral_attributions set status = 'pending', reason = null, decided_by = p_actor where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'released', 'reviewed');
  elsif p_decision = 'reject' then
    if a.status not in ('held', 'pending') then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
    update public.referral_attributions set status = 'rejected', reason = coalesce(a.reason, 'rejected_on_review'), decided_by = p_actor where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'rejected', 'reviewed');
    update public.referrals set status = 'rejected', reason = 'rejected_on_review' where referred_id = p_referred;
  else
    raise exception 'partners:bad_decision' using errcode = 'P0001';
  end if;
  return jsonb_build_object('status', (select status from public.referral_attributions where referred_id = p_referred));
end $$;
revoke all on function public.referral_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.referral_review(uuid, text, text) to service_role;

-- ───────────────────────── tracked links ─────────────────────────
create or replace function public.referral_link_create(p_owner uuid, p_moment text, p_channel text, p_campaign text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cap int := coalesce((select (value)::int from private.settings where key = 'referral_link_cap'), 60);
  v_code text; v_id uuid; v_tries int := 0; v_moment text := coalesce(nullif(p_moment, ''), 'general');
  v_channel text := coalesce(nullif(p_channel, ''), 'direct'); v_campaign text := coalesce(p_campaign, '');
begin
  if not exists (select 1 from public.profiles where id = p_owner) then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select id, code into v_id, v_code from public.referral_links
    where owner_id = p_owner and moment = v_moment and channel = v_channel and campaign = v_campaign and ambassador_id is null and share_id is null and revoked_at is null;
  if v_id is not null then return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', false); end if;
  if (select count(*) from public.referral_links where owner_id = p_owner and revoked_at is null) >= v_cap then raise exception 'partners:link_cap' using errcode = 'P0001'; end if;
  loop
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    begin
      insert into public.referral_links (code, owner_id, moment, channel, campaign) values (v_code, p_owner, v_moment, v_channel, v_campaign) returning id into v_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', true);
end $$;
revoke all on function public.referral_link_create(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.referral_link_create(uuid, text, text, text) to service_role;

-- A link visit: increments an anonymous daily counter and answers whether the code is valid. Nothing about the visitor is stored.
create or replace function public.referral_link_visit(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.referral_resolve(p_code);
  if r.referrer is null then return jsonb_build_object('valid', false); end if;
  if r.link is not null then
    insert into public.referral_link_visits (link_id, day, visits) values (r.link, (now() at time zone 'utc')::date, 1)
    on conflict (link_id, day) do update set visits = public.referral_link_visits.visits + 1;
  end if;
  return jsonb_build_object('valid', true, 'tracked', r.link is not null);
end $$;
revoke all on function public.referral_link_visit(text) from public, anon, authenticated;
grant execute on function public.referral_link_visit(text) to service_role;

-- ───────────────────────── what the invite page shows ─────────────────────────
-- Same keys as before (confirmed, stage, rewarded) so existing clients keep working; "confirmed" now means ACTIVATED.
create or replace function public.my_referral_progress() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_activated int; v_joined int;
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_stage int;
begin
  select count(*) filter (where status = 'activated'), count(*) filter (where status <> 'rejected') into v_activated, v_joined
    from public.referral_attributions where referrer_id = auth.uid();
  v_stage := case
    when v_activated >= v_goal then 5
    when v_activated >= v_goal * 0.75 then 4
    when v_activated >= v_goal * 0.45 then 3
    when v_activated >= v_goal * 0.2 then 2
    when v_activated >= greatest(1, v_goal * 0.05) then 1
    else 0 end;
  return json_build_object('confirmed', v_activated, 'activated', v_activated, 'joined', v_joined, 'stage', v_stage,
    'rewarded', exists (select 1 from public.referral_rewards where referrer_id = auth.uid()));
end $$;
revoke all on function public.my_referral_progress() from public, anon;
grant execute on function public.my_referral_progress() to authenticated;

-- ───────────────────────── admin review queue ─────────────────────────
-- Held accounts for a human to release or reject. Admin-only (the server checks ADMIN_EMAILS first). Internal ids only: no email, no name.
create or replace function public.referral_admin_held(p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('referredId', referred_id, 'referrerId', referrer_id, 'reason', reason, 'channel', channel, 'campaign', campaign, 'signedUpAt', signed_up_at) order by signed_up_at desc), '[]'::jsonb)
  from (select * from public.referral_attributions where status = 'held' order by signed_up_at desc limit least(greatest(p_limit, 1), 500)) h
$$;
revoke all on function public.referral_admin_held(int) from public, anon, authenticated;
grant execute on function public.referral_admin_held(int) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000029', '0075_referral_attribution') on conflict do nothing;
commit;

