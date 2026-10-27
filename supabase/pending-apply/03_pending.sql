-- ===== 0067_growth_referrals_partners_experiments =====
begin;
-- M18 Growth Runtime: referral attribution (additive), partners, outreach, hypotheses, experiments, outcomes.
-- referrals (0001/0002) already exists with RLS "see my referrals". It is EXTENDED additively; the growth role gets no grant on it.
-- Aggregate referral funnel counts reach growth through the read-only growth_sense_referrals (0068) and growth_referral_events.
-- Rollback: alter table public.referrals drop column source_channel, drop column campaign; drop the growth_* tables below.

alter table public.referrals add column if not exists source_channel text check (source_channel is null or source_channel ~ '^[a-z0-9_]{1,40}$');
alter table public.referrals add column if not exists campaign text check (campaign is null or campaign ~ '^[a-z0-9_-]{1,60}$');
comment on column public.referrals.source_channel is 'Optional attribution: the channel the invite link was shared on. Written by the referral claim flow, never by growth.';

-- Aggregate, identity-free referral funnel counts per day/channel recorded by the operator or sensing job.
create table public.growth_referral_events (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  kind text not null check (kind in ('link_visit', 'signup', 'confirmed', 'rejected')),
  channel text not null default 'unknown' check (channel ~ '^[a-z0-9_]{1,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,60}$'),
  event_count int not null check (event_count >= 0),
  distinct_referrers int check (distinct_referrers is null or distinct_referrers >= 5),
  created_at timestamptz not null default now(),
  unique (day, kind, channel, campaign)
);

create table public.growth_partners (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  name text not null check (length(name) between 1 and 200),
  kind text not null check (kind in ('university', 'ngo', 'community', 'media', 'employer', 'creator', 'other')),
  status text not null default 'prospect' check (status in ('prospect', 'contacted', 'active', 'declined', 'paused')),
  public_url text check (public_url is null or public_url ~ '^https://'),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.growth_outreach (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.growth_partners (id),
  outreach_key text not null unique check (length(outreach_key) between 1 and 120),
  channel text not null check (channel in ('email', 'dm', 'form', 'call', 'meeting', 'other')),
  status text not null default 'planned' check (status in ('planned', 'sent', 'replied', 'agreed', 'declined', 'no_response')),
  decision_id uuid references public.growth_decisions (id),
  summary text check (summary is null or length(summary) <= 2000),
  sent_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_outreach_partner on public.growth_outreach (partner_id);
create index growth_outreach_decision on public.growth_outreach (decision_id) where decision_id is not null;

create table public.growth_hypotheses (
  id uuid primary key default gen_random_uuid(),
  hyp_key text not null unique check (length(hyp_key) between 1 and 120),
  statement text not null check (length(statement) between 1 and 1000),
  demand_object_id uuid references public.growth_demand_objects (id),
  decision_id uuid references public.growth_decisions (id),
  status text not null default 'open' check (status in ('open', 'supported', 'refuted', 'inconclusive', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_hypotheses_demand on public.growth_hypotheses (demand_object_id) where demand_object_id is not null;
create index growth_hypotheses_decision on public.growth_hypotheses (decision_id) where decision_id is not null;

create table public.growth_experiments (
  id uuid primary key default gen_random_uuid(),
  exp_key text not null unique check (length(exp_key) between 1 and 120),
  hypothesis_id uuid not null references public.growth_hypotheses (id),
  name text not null check (length(name) between 1 and 200),
  variants jsonb not null check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) between 2 and 8),
  primary_metric text not null check (length(primary_metric) between 1 and 80),
  min_sample int not null default 100 check (min_sample >= 1),
  status text not null default 'planned' check (status in ('planned', 'running', 'stopped', 'completed')),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_experiments_hypothesis on public.growth_experiments (hypothesis_id);

create table public.growth_experiment_outcomes (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  variant text not null check (length(variant) between 1 and 80),
  metric text not null check (length(metric) between 1 and 80),
  sample_size int not null check (sample_size >= 0),
  metric_value numeric not null,
  observed_on date not null,
  -- 'supports' / 'refutes' are only accepted when sample_size >= the experiment's min_sample (enforced in the API function).
  result text not null check (result in ('supports', 'refutes', 'inconclusive')),
  created_at timestamptz not null default now(),
  unique (experiment_id, variant, metric, observed_on)
);

do $$
declare t text;
begin
  for t in select unnest(array['growth_referral_events','growth_partners','growth_outreach','growth_hypotheses','growth_experiments','growth_experiment_outcomes']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy growth_owner_rw on public.%I for all to growth_owner using (true) with check (true)', t);
    execute format('grant select, insert, update on table public.%I to growth_owner', t);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000021', '0067_growth_referrals_partners_experiments') on conflict do nothing;
commit;

-- ===== 0068_growth_sensing =====
begin;
-- M19 Sensing layer: read-only, k-anonymous aggregates over existing first-party data, plus a privacy-light search-term sink.
--
-- Every growth_sense_* function is read-only (SELECT only; asserted by tests/sql/growth-sensing.sql), returns aggregates only,
-- and suppresses any cell backed by fewer than growth_k_min() = 5 distinct users/visitors. No new personal data is collected.
-- Visitor ids in analytics_events are daily hashes, so "distinct visitors" over a multi-day window means visitor-days.
-- Executable by service_role only. Rollback: drop the growth_sense_* functions, growth_k_min, growth_search_terms, growth_record_search_term.

create or replace function public.growth_k_min() returns int language sql immutable as $$ select 5 $$;

-- Which internal sources actually exist in this database (feature detection; other workstreams' tables may not exist yet).
create or replace function public.growth_sense_available() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'analytics_events', to_regclass('public.analytics_events') is not null,
    'user_state', to_regclass('public.user_state') is not null,
    'referrals', to_regclass('public.referrals') is not null,
    'learner_evidence', to_regclass('public.learner_evidence') is not null,
    'growth_search_terms', to_regclass('public.growth_search_terms') is not null,
    'growth_distribution_results', to_regclass('public.growth_distribution_results') is not null
  );
$$;

-- ───────────────────────── search terms (the only new first-party sink; no user id, no raw IP) ─────────────────────────
create table public.growth_search_terms (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  term text not null check (
    length(term) between 2 and 80
    and term = lower(term)
    and term !~ '[@/\\]'                  -- no emails, URLs or paths
    and term !~ '[0-9]{6,}'               -- no phone / id numbers
  ),
  result_bucket text not null check (result_bucket in ('zero', 'some')),
  visitor text not null check (length(visitor) between 8 and 64), -- the daily-rotating analytics hash, not a person
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now()
);
create index growth_search_terms_day_term on public.growth_search_terms (day, term);

alter table public.growth_search_terms enable row level security;
revoke all on table public.growth_search_terms from public, anon, authenticated;
create policy growth_owner_rw on public.growth_search_terms for all to growth_owner using (true) with check (true);
grant select, insert, delete on table public.growth_search_terms to growth_owner;

-- Producer entry point (called by the server collector, see docs/integration/growth.md). Rejects PII-looking terms silently.
create or replace function public.growth_record_search_term(p_term text, p_zero boolean, p_visitor text, p_country text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_term text := lower(regexp_replace(btrim(coalesce(p_term, '')), '\s+', ' ', 'g'));
begin
  if length(v_term) < 2 or length(v_term) > 80 or v_term ~ '[@/\\]' or v_term ~ '[0-9]{6,}' then return false; end if;
  if p_visitor is null or length(p_visitor) < 8 then return false; end if;
  insert into growth_search_terms (term, result_bucket, visitor, country)
  values (v_term, case when p_zero then 'zero' else 'some' end, left(p_visitor, 64),
          case when p_country ~ '^[A-Z]{2}$' then p_country else null end);
  return true;
end $$;

create or replace function public.growth_purge_search_terms(p_days int default 395) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from growth_search_terms where day < current_date - greatest(p_days, 30);
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────────────────── read-only aggregates ─────────────────────────
create or replace function public.growth_sense_search_terms(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by (x->>'searchers')::int desc, x->>'term'), '[]'::jsonb) from (
    select jsonb_build_object('term', term, 'searchers', count(distinct visitor), 'searches', count(*),
             'zeroResultSearchers', count(distinct visitor) filter (where result_bucket = 'zero'),
             'zeroResultSearches', count(*) filter (where result_bucket = 'zero')) x
    from growth_search_terms where day between p_from and p_to
    group by term having count(distinct visitor) >= growth_k_min()
    order by count(distinct visitor) desc, term limit 500
  ) s;
$$;

create or replace function public.growth_sense_events(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by (x->>'visitors')::int desc, x->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('name', name, 'country', coalesce(country, 'unknown'), 'visitors', count(distinct visitor),
             'sessions', count(distinct session_id) filter (where session_id is not null), 'events', count(*)) x
    from analytics_events where kind = 'event' and name is not null and at >= p_from and at < p_to + 1
    group by name, coalesce(country, 'unknown') having count(distinct visitor) >= growth_k_min()
    order by count(distinct visitor) desc limit 1000
  ) s;
$$;

create or replace function public.growth_sense_pages(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by (x->>'visitors')::int desc, x->>'path'), '[]'::jsonb) from (
    select jsonb_build_object('path', path, 'country', coalesce(country, 'unknown'), 'visitors', count(distinct visitor), 'views', count(*)) x
    from analytics_events where kind = 'view' and at >= p_from and at < p_to + 1
    group by path, coalesce(country, 'unknown') having count(distinct visitor) >= growth_k_min()
    order by count(distinct visitor) desc limit 1000
  ) s;
$$;

create or replace function public.growth_sense_referrers(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by (x->>'visitors')::int desc, x->>'referrer'), '[]'::jsonb) from (
    select jsonb_build_object('referrer', coalesce(referrer, 'direct'), 'utmSource', coalesce(utm_source, ''),
             'utmCampaign', coalesce(utm_campaign, ''), 'visitors', count(distinct visitor), 'views', count(*)) x
    from analytics_events where kind = 'view' and at >= p_from and at < p_to + 1
    group by coalesce(referrer, 'direct'), coalesce(utm_source, ''), coalesce(utm_campaign, '')
    having count(distinct visitor) >= growth_k_min()
    order by count(distinct visitor) desc limit 500
  ) s;
$$;

-- Saves / applications / reminders from synced user_state, aggregated across users. A cell needs >= 5 distinct users.
create or replace function public.growth_sense_user_state() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with st as (select user_id, state from user_state),
  saves as (
    select s.val as opportunity_id, count(distinct st.user_id) users
    from st, lateral jsonb_array_elements_text(case when jsonb_typeof(st.state->'saved') = 'array' then st.state->'saved' else '[]'::jsonb end) as s(val)
    group by s.val
  ),
  apps as (
    select a->>'status' as status, count(distinct st.user_id) users, count(*) n
    from st, lateral jsonb_array_elements(case when jsonb_typeof(st.state->'applications') = 'array' then st.state->'applications' else '[]'::jsonb end) a
    where a->>'status' in ('saved', 'in-progress', 'submitted', 'decision')
    group by a->>'status'
  ),
  app_opps as (
    select a->>'oppId' as opportunity_id, count(distinct st.user_id) users
    from st, lateral jsonb_array_elements(case when jsonb_typeof(st.state->'applications') = 'array' then st.state->'applications' else '[]'::jsonb end) a
    where a->>'oppId' is not null group by a->>'oppId'
  ),
  reminders as (
    select count(distinct st.user_id) users
    from st, lateral jsonb_array_elements(case when jsonb_typeof(st.state->'routines') = 'array' then st.state->'routines' else '[]'::jsonb end) r
    where (r->>'on')::boolean is true
  )
  select jsonb_build_object(
    'totalUsers', case when (select count(*) from st) >= growth_k_min() then (select count(*) from st) else null end,
    'savedByOpportunity', (select coalesce(jsonb_agg(jsonb_build_object('opportunityId', opportunity_id, 'users', users) order by users desc, opportunity_id), '[]'::jsonb)
                           from saves where users >= growth_k_min()),
    'applicationsByStatus', (select coalesce(jsonb_agg(jsonb_build_object('status', status, 'users', users, 'applications', n) order by status), '[]'::jsonb)
                             from apps where users >= growth_k_min()),
    'applicationsByOpportunity', (select coalesce(jsonb_agg(jsonb_build_object('opportunityId', opportunity_id, 'users', users) order by users desc, opportunity_id), '[]'::jsonb)
                                  from app_opps where users >= growth_k_min()),
    'usersWithReminders', (select case when users >= growth_k_min() then users else null end from reminders)
  );
$$;

-- Referral funnel counts (no identities). A day/channel cell needs >= 5 distinct referrers.
create or replace function public.growth_sense_referrals(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x->>'day', x->>'channel', x->>'status'), '[]'::jsonb) from (
    select jsonb_build_object('day', created_at::date, 'channel', coalesce(source_channel, 'unknown'), 'status', status,
             'referrals', count(*), 'distinctReferrers', count(distinct referrer_id)) x
    from referrals where created_at >= p_from and created_at < p_to + 1
    group by created_at::date, coalesce(source_channel, 'unknown'), status
    having count(distinct referrer_id) >= growth_k_min()
  ) s;
$$;

-- Learning / career activity from the learner evidence ledger (0045), if it exists. Aggregated by school and evidence kind.
create or replace function public.growth_sense_learning(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  if to_regclass('public.learner_evidence') is null then return null; end if;
  execute $q$
    select coalesce(jsonb_agg(x order by x->>'school', x->>'kind'), '[]'::jsonb) from (
      select jsonb_build_object('school', split_part(skill, '.', 1), 'kind', kind, 'learners', count(distinct user_id), 'records', count(*)) x
      from learner_evidence where at >= $1 and at < $2 + 1
      group by split_part(skill, '.', 1), kind having count(distinct user_id) >= growth_k_min()
    ) s
  $q$ into r using p_from, p_to;
  return r;
end $$;

-- ───────────────────────── grants ─────────────────────────
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'growth\_sense\_%' or p.proname in ('growth_record_search_term', 'growth_purge_search_terms')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
-- The two search-term writers only touch growth_search_terms; give them to growth_owner so they cannot reach anything else.
-- ALTER ... OWNER needs CREATE on the schema for the new owner; granted only for the duration of this statement block.
grant create on schema public to growth_owner;
alter function public.growth_record_search_term(text, boolean, text, text) owner to growth_owner;
alter function public.growth_purge_search_terms(int) owner to growth_owner;
revoke create on schema public from growth_owner;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000022', '0068_growth_sensing') on conflict do nothing;
commit;

-- ===== 0069_growth_api =====
begin;
-- M18 Growth Runtime: the narrow verb interface (growth_api_*). This is the ONLY write path the HTTP operator API uses.
--
-- Every function is SECURITY DEFINER and OWNED BY growth_owner, a role with privileges on growth_* tables only (see 0065-0068).
-- The functions therefore cannot touch authentication, payments, subscriptions, eligibility, learner evidence, certificates,
-- referrals, profiles or opportunity truth: the database would refuse. Execute is granted to service_role only.
-- Conventions: each write verb is (p_key text, p jsonb) -> jsonb. p_key is the caller's idempotency key (8-128 chars): replaying
-- the same key and payload returns the stored response and writes nothing; the same key with a different payload is rejected.
-- Errors are raised as 'growth:<code>' so the HTTP layer can map them to 4xx.
-- Rollback: drop every function named growth_api_* / growth_idem_* / growth_need / growth_cell / growth_source / growth_run_state.

-- ───────────────────────── helpers ─────────────────────────
create or replace function public.growth_need(p jsonb, k text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' or p->>k is null or btrim(p->>k) = '' then
    raise exception 'growth:missing_%', k using errcode = 'P0001';
  end if;
  return p->>k;
end $$;

create or replace function public.growth_idem_check(p_verb text, p_key text, p_hash text) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare r record;
begin
  if p_key is null or length(p_key) < 8 or length(p_key) > 128 then
    raise exception 'growth:bad_idempotency_key' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_verb || ':' || p_key, 0));
  select request_hash, response into r from growth_idempotency where verb = p_verb and idem_key = p_key;
  if not found then return null; end if;
  if r.request_hash <> p_hash then
    raise exception 'growth:idempotency_key_reused' using errcode = 'P0001';
  end if;
  return r.response || '{"replayed":true}'::jsonb;
end $$;

create or replace function public.growth_idem_store(p_verb text, p_key text, p_hash text, p_response jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
begin
  insert into growth_idempotency (verb, idem_key, request_hash, response) values (p_verb, p_key, p_hash, p_response)
  on conflict do nothing;
  return p_response;
end $$;

create or replace function public.growth_source(p_slug text) returns uuid
language plpgsql stable set search_path = public, pg_temp as $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status from growth_sources where slug = p_slug;
  if v_id is null then raise exception 'growth:unknown_source' using errcode = 'P0001'; end if;
  -- An adapter whose source is not connected can never produce signals: no fabricated data.
  if v_status <> 'connected' then raise exception 'growth:source_not_connected' using errcode = 'P0001'; end if;
  return v_id;
end $$;

create or replace function public.growth_cell(p jsonb) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare v_key text; v_id uuid; c text := nullif(p->>'country', ''); d text := nullif(p->>'destination', ''); f text := nullif(p->>'field', ''); a text := nullif(p->>'audience', '');
begin
  if p is null or jsonb_typeof(p) <> 'object' or coalesce(c, d, f, a) is null then return null; end if;
  v_key := concat_ws('|', coalesce(c, '-'), coalesce(d, '-'), coalesce(f, '-'), coalesce(a, '-'));
  insert into growth_market_cells (cell_key, country, destination, field, audience) values (v_key, c, d, f, a)
  on conflict (cell_key) do nothing;
  select id into v_id from growth_market_cells where cell_key = v_key;
  return v_id;
end $$;

create or replace function public.growth_run_state(p_run uuid) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare r growth_runs; v_remaining jsonb;
begin
  select * into r from growth_runs where id = p_run;
  if not found then return null; end if;
  select coalesce(jsonb_agg(s order by ord), '[]'::jsonb) into v_remaining
    from jsonb_array_elements_text(r.plan) with ordinality as t(s, ord) where s <> all (r.steps_done);
  return jsonb_build_object(
    'run', jsonb_build_object('id', r.id, 'runKey', r.run_key, 'kind', r.kind, 'status', r.status, 'plan', r.plan,
            'stepsDone', to_jsonb(r.steps_done), 'cursor', r.cursor, 'error', r.error, 'startedAt', r.started_at, 'updatedAt', r.updated_at, 'completedAt', r.completed_at),
    'nextStep', case when r.status in ('completed', 'abandoned') then null else v_remaining->0 end,
    'remaining', v_remaining);
end $$;

-- ───────────────────────── runs ─────────────────────────
create or replace function public.growth_api_start_run(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('start_run', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'run_key'); perform growth_need(p, 'kind');
  if jsonb_typeof(p->'plan') is distinct from 'array' or jsonb_array_length(p->'plan') = 0 then raise exception 'growth:missing_plan' using errcode = 'P0001'; end if;
  -- One run per run_key: a retried scheduled run resumes the existing run instead of creating a second.
  insert into growth_runs (run_key, kind, plan, operator_label) values (p->>'run_key', p->>'kind', p->'plan', p->>'operator_label')
  on conflict (run_key) do nothing returning id into v_id;
  if v_id is null then select id into v_id from growth_runs where run_key = p->>'run_key'; v_resp := growth_run_state(v_id) || '{"created":false}'::jsonb;
  else v_resp := growth_run_state(v_id) || '{"created":true}'::jsonb; end if;
  return growth_idem_store('start_run', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_checkpoint_run(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; r growth_runs; v_step text := p->>'step'; v_status text := p->>'status'; v_resp jsonb;
begin
  v_prev := growth_idem_check('checkpoint_run', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select * into r from growth_runs where id = (growth_need(p, 'run_id'))::uuid for update;
  if not found then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  if r.status in ('completed', 'abandoned') then raise exception 'growth:run_closed' using errcode = 'P0001'; end if;
  if v_step is not null then
    if not (r.plan @> to_jsonb(v_step)) then raise exception 'growth:step_not_in_plan' using errcode = 'P0001'; end if;
    if not (v_step = any (r.steps_done)) then r.steps_done := array_append(r.steps_done, v_step); end if;
  end if;
  if v_status is not null and v_status not in ('running', 'paused', 'failed', 'abandoned') then raise exception 'growth:bad_status' using errcode = 'P0001'; end if;
  update growth_runs set steps_done = r.steps_done,
      cursor = coalesce(p->'cursor', cursor),
      status = coalesce(v_status, status),
      error = case when coalesce(v_status, status) = 'failed' then left(p->>'error', 1000) else null end,
      updated_at = now()
    where id = r.id;
  -- All plan steps done -> completed.
  update growth_runs set status = 'completed', completed_at = now()
    where id = r.id and status = 'running'
      and not exists (select 1 from jsonb_array_elements_text(plan) s where s <> all (steps_done));
  v_resp := growth_run_state(r.id);
  return growth_idem_store('checkpoint_run', p_key, v_hash, v_resp);
end $$;

-- Read: the run (given, or the latest unfinished one) with its next unfinished step, plus counts. No key needed.
create or replace function public.growth_api_read_state(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_run uuid := nullif(p->>'run_id', '')::uuid; v_state jsonb;
begin
  if v_run is null then
    select id into v_run from growth_runs where status in ('running', 'paused', 'failed') order by started_at desc limit 1;
  end if;
  v_state := case when v_run is null then jsonb_build_object('run', null, 'nextStep', null, 'remaining', '[]'::jsonb) else growth_run_state(v_run) end;
  return v_state || jsonb_build_object(
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'kind', kind, 'status', status, 'note', note) order by slug), '[]'::jsonb) from growth_sources),
    'counts', jsonb_build_object(
      'signalsInRun', case when v_run is null then 0 else (select count(*) from growth_signals where run_id = v_run) end,
      'decisionsInRun', case when v_run is null then 0 else (select count(*) from growth_decisions where run_id = v_run) end,
      'activeDemandObjects', (select count(*) from growth_demand_objects where status = 'active'),
      'queuedDistributionJobs', (select count(*) from growth_distribution_jobs where status = 'queued')));
end $$;

-- ───────────────────────── signals, demand objects, observations ─────────────────────────
create or replace function public.growth_api_record_signal(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_src uuid; v_id uuid; v_ud boolean := coalesce((p->>'user_derived')::boolean, false);
        v_du int := (p->>'distinct_users')::int; v_resp jsonb; v_existing boolean := false;
begin
  v_prev := growth_idem_check('record_signal', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  v_src := growth_source(growth_need(p, 'source_slug'));
  perform growth_need(p, 'kind'); perform growth_need(p, 'signal_key'); perform growth_need(p, 'occurred_on'); perform growth_need(p, 'value');
  if v_ud and (v_du is null or v_du < growth_k_min()) then
    return growth_idem_store('record_signal', p_key, v_hash, jsonb_build_object('suppressed', true, 'reason', 'k_anonymity', 'minimum', growth_k_min()));
  end if;
  insert into growth_signals (source_id, signal_key, kind, occurred_on, window_days, market_cell_id, dims, value, distinct_users, user_derived, run_id)
  values (v_src, p->>'signal_key', p->>'kind', (p->>'occurred_on')::date, coalesce((p->>'window_days')::int, 1), growth_cell(p->'market'),
          coalesce(p->'dims', '{}'::jsonb), (p->>'value')::numeric, v_du, v_ud, nullif(p->>'run_id', '')::uuid)
  on conflict (source_id, signal_key) do nothing returning id into v_id;
  if v_id is null then select id into v_id from growth_signals where source_id = v_src and signal_key = p->>'signal_key'; v_existing := true; end if;
  v_resp := jsonb_build_object('signalId', v_id, 'created', not v_existing);
  return growth_idem_store('record_signal', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_upsert_demand_object(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_new boolean; v_resp jsonb;
begin
  v_prev := growth_idem_check('upsert_demand_object', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'dedupe_key'); perform growth_need(p, 'intent');
  insert into growth_demand_objects (dedupe_key, intent, audience, geography, lifecycle_stage, related_entity_type, related_entity_id, market_cell_id)
  values (p->>'dedupe_key', p->>'intent', coalesce(p->>'audience', 'unknown'), coalesce(p->>'geography', 'unknown'),
          coalesce(p->>'lifecycle_stage', 'unknown'), coalesce(p->>'related_entity_type', 'none'), nullif(p->>'related_entity_id', ''), growth_cell(p->'market'))
  on conflict (dedupe_key) do update set updated_at = now(), market_cell_id = coalesce(growth_demand_objects.market_cell_id, excluded.market_cell_id),
      status = case when growth_demand_objects.status = 'dormant' then 'active' else growth_demand_objects.status end
  returning id, (xmax = 0) into v_id, v_new;
  v_resp := jsonb_build_object('demandObjectId', v_id, 'created', v_new);
  return growth_idem_store('upsert_demand_object', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_record_observation(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_obj uuid := (growth_need(p, 'demand_object_id'))::uuid; v_sig uuid := nullif(p->>'signal_id', '')::uuid;
        v_src uuid; v_du int := (p->>'distinct_users')::int; v_id uuid; v_resp jsonb; v_day date := (growth_need(p, 'observed_on'))::date;
begin
  v_prev := growth_idem_check('record_observation', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'obs_key'); perform growth_need(p, 'metric'); perform growth_need(p, 'value');
  if not exists (select 1 from growth_demand_objects where id = v_obj) then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  if v_sig is not null then
    select source_id into v_src from growth_signals where id = v_sig;
    if v_src is null then raise exception 'growth:unknown_signal' using errcode = 'P0001'; end if;
    -- An observation inherits the signal's k-anonymity: it may not claim a user count the signal could not support.
    if exists (select 1 from growth_signals where id = v_sig and user_derived) and v_du is null then
      select distinct_users into v_du from growth_signals where id = v_sig;
    end if;
  else
    v_src := growth_source(growth_need(p, 'source_slug'));
  end if;
  if v_du is not null and v_du < growth_k_min() then
    return growth_idem_store('record_observation', p_key, v_hash, jsonb_build_object('suppressed', true, 'reason', 'k_anonymity', 'minimum', growth_k_min()));
  end if;
  insert into growth_demand_observations (demand_object_id, signal_id, obs_key, metric, value, distinct_users, observed_on, source_id, evidence)
  values (v_obj, v_sig, p->>'obs_key', p->>'metric', (p->>'value')::numeric, v_du, v_day, v_src, coalesce(p->'evidence', '{}'::jsonb))
  on conflict (demand_object_id, obs_key) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from growth_demand_observations where demand_object_id = v_obj and obs_key = p->>'obs_key';
    v_resp := jsonb_build_object('observationId', v_id, 'created', false);
  else
    update growth_demand_objects set last_observed_at = greatest(coalesce(last_observed_at, v_day::timestamptz), v_day::timestamptz), updated_at = now() where id = v_obj;
    v_resp := jsonb_build_object('observationId', v_id, 'created', true);
  end if;
  return growth_idem_store('record_observation', p_key, v_hash, v_resp);
end $$;

-- The score and its terms are computed by the deterministic domain code (src/domain/growth/score.ts). The database refuses a
-- score whose terms do not sum to it, or whose terms cite an observation that does not belong to this demand object.
create or replace function public.growth_api_set_score(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_obj uuid := (growth_need(p, 'demand_object_id'))::uuid; v_score numeric := (growth_need(p, 'score'))::numeric;
        t jsonb; v_sum numeric := 0; v_resp jsonb; o text;
begin
  v_prev := growth_idem_check('set_score', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if jsonb_typeof(p->'breakdown'->'terms') is distinct from 'array' then raise exception 'growth:missing_breakdown' using errcode = 'P0001'; end if;
  for t in select * from jsonb_array_elements(p->'breakdown'->'terms') loop
    v_sum := v_sum + (t->>'points')::numeric;
    if (t->>'points')::numeric > 0 and (jsonb_typeof(t->'observation_ids') is distinct from 'array' or jsonb_array_length(t->'observation_ids') = 0) then
      raise exception 'growth:untraceable_term' using errcode = 'P0001';
    end if;
    for o in select jsonb_array_elements_text(coalesce(t->'observation_ids', '[]'::jsonb)) loop
      if not exists (select 1 from growth_demand_observations where id = o::uuid and demand_object_id = v_obj) then
        raise exception 'growth:foreign_observation' using errcode = 'P0001';
      end if;
    end loop;
  end loop;
  if abs(v_sum - v_score) > 0.01 then raise exception 'growth:score_mismatch' using errcode = 'P0001'; end if;
  update growth_demand_objects set priority_score = v_score, score_breakdown = p->'breakdown', scored_at = now(), updated_at = now() where id = v_obj;
  if not found then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  v_resp := jsonb_build_object('demandObjectId', v_obj, 'score', v_score);
  return growth_idem_store('set_score', p_key, v_hash, v_resp);
end $$;

-- ───────────────────────── decisions ─────────────────────────
create or replace function public.growth_api_record_decision(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_kind text := growth_need(p, 'kind'); v_n int := 0; x text; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_decision', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'subject_type'); perform growth_need(p, 'summary'); perform growth_need(p, 'rationale');
  v_n := coalesce(jsonb_array_length(p->'observation_ids'), 0) + coalesce(jsonb_array_length(p->'signal_ids'), 0);
  if v_n = 0 and not (v_kind in ('hold', 'no_action') and nullif(btrim(coalesce(p->>'no_evidence_reason', '')), '') is not null) then
    raise exception 'growth:decision_requires_evidence' using errcode = 'P0001';
  end if;
  insert into growth_decisions (run_id, kind, subject_type, subject_id, summary, rationale, outcome, no_evidence_reason)
  values (nullif(p->>'run_id', '')::uuid, v_kind, p->>'subject_type', nullif(p->>'subject_id', ''), p->>'summary', p->>'rationale',
          coalesce(p->'outcome', '{}'::jsonb), nullif(p->>'no_evidence_reason', ''))
  returning id into v_id;
  for x in select jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)) loop
    insert into growth_decision_evidence (decision_id, observation_id) values (v_id, x::uuid) on conflict do nothing;
  end loop;
  for x in select jsonb_array_elements_text(coalesce(p->'signal_ids', '[]'::jsonb)) loop
    insert into growth_decision_evidence (decision_id, signal_id) values (v_id, x::uuid) on conflict do nothing;
  end loop;
  v_resp := jsonb_build_object('decisionId', v_id, 'evidenceCount', (select count(*) from growth_decision_evidence where decision_id = v_id));
  return growth_idem_store('record_decision', p_key, v_hash, v_resp);
end $$;

-- "Why was this decision made": the decision, every observation and signal behind it, the demand objects and their score terms.
create or replace function public.growth_api_explain_decision(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_id uuid := (growth_need(p, 'decision_id'))::uuid; d growth_decisions;
begin
  select * into d from growth_decisions where id = v_id;
  if not found then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'decision', jsonb_build_object('id', d.id, 'runId', d.run_id, 'kind', d.kind, 'subjectType', d.subject_type, 'subjectId', d.subject_id, 'summary', d.summary,
                'rationale', d.rationale, 'outcome', d.outcome, 'noEvidenceReason', d.no_evidence_reason, 'decidedBy', d.decided_by, 'decidedAt', d.decided_at),
    'evidence', (select coalesce(jsonb_agg(jsonb_build_object(
          'note', e.note,
          'observation', case when o.id is null then null else jsonb_build_object('id', o.id, 'metric', o.metric, 'value', o.value, 'distinctUsers', o.distinct_users,
                           'observedOn', o.observed_on, 'demandObjectId', o.demand_object_id, 'evidence', o.evidence) end,
          'signal', case when s.id is null then null else jsonb_build_object('id', s.id, 'kind', s.kind, 'value', s.value, 'distinctUsers', s.distinct_users,
                           'occurredOn', s.occurred_on, 'dims', s.dims, 'source', src.slug, 'sourceStatus', src.status) end
        ) order by e.created_at, e.id), '[]'::jsonb)
        from growth_decision_evidence e
        left join growth_demand_observations o on o.id = e.observation_id
        left join growth_signals s on s.id = coalesce(e.signal_id, o.signal_id)
        left join growth_sources src on src.id = s.source_id
        where e.decision_id = d.id),
    'demandObjects', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'intent', g.intent, 'geography', g.geography, 'audience', g.audience,
          'lifecycleStage', g.lifecycle_stage, 'priorityScore', g.priority_score, 'scoreBreakdown', g.score_breakdown) order by g.id), '[]'::jsonb)
        from growth_demand_objects g where g.id in (
          select o.demand_object_id from growth_decision_evidence e join growth_demand_observations o on o.id = e.observation_id where e.decision_id = d.id
          union select (d.subject_id)::uuid where d.subject_type = 'demand_object' and d.subject_id ~ '^[0-9a-f-]{36}$')));
end $$;

-- ───────────────────────── reads for the operator and for G1 ─────────────────────────
create or replace function public.growth_api_list_signals(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_kinds text[] := case when jsonb_typeof(p->'kinds') = 'array' then array(select jsonb_array_elements_text(p->'kinds')) else null end;
begin
  return (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('id', s.id, 'kind', s.kind, 'occurredOn', s.occurred_on, 'windowDays', s.window_days, 'dims', s.dims, 'value', s.value,
             'distinctUsers', s.distinct_users, 'userDerived', s.user_derived, 'source', src.slug, 'signalKey', s.signal_key,
             'country', c.country, 'destination', c.destination, 'field', c.field) x
    from growth_signals s join growth_sources src on src.id = s.source_id left join growth_market_cells c on c.id = s.market_cell_id
    where (v_kinds is null or s.kind = any (v_kinds))
      and s.occurred_on >= coalesce((p->>'from')::date, current_date - 400) and s.occurred_on <= coalesce((p->>'to')::date, current_date)
    order by s.occurred_on desc, s.id limit least(coalesce((p->>'limit')::int, 2000), 5000)) q);
end $$;

create or replace function public.growth_api_list_demand_objects(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('id', g.id, 'dedupeKey', g.dedupe_key, 'intent', g.intent, 'audience', g.audience, 'geography', g.geography,
             'lifecycleStage', g.lifecycle_stage, 'relatedEntityType', g.related_entity_type, 'relatedEntityId', g.related_entity_id,
             'status', g.status, 'priorityScore', g.priority_score, 'scoredAt', g.scored_at, 'lastObservedAt', g.last_observed_at) x
    from growth_demand_objects g where g.status = coalesce(p->>'status', 'active')
    order by g.priority_score desc nulls last, g.last_observed_at desc nulls last, g.id limit least(coalesce((p->>'limit')::int, 100), 500)) q);
end $$;

create or replace function public.growth_api_list_observations(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('id', o.id, 'demandObjectId', o.demand_object_id, 'signalId', o.signal_id, 'metric', o.metric, 'value', o.value,
             'distinctUsers', o.distinct_users, 'observedOn', o.observed_on, 'source', src.slug) x
    from growth_demand_observations o join growth_sources src on src.id = o.source_id
    where o.demand_object_id = (growth_need(p, 'demand_object_id'))::uuid
    order by o.observed_on desc, o.id limit least(coalesce((p->>'limit')::int, 500), 2000)) q);
end $$;

-- ───────────────────────── content and distribution ─────────────────────────
create or replace function public.growth_api_create_content_asset(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('create_content_asset', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'slug'); perform growth_need(p, 'kind'); perform growth_need(p, 'title');
  begin
    insert into growth_content_assets (slug, kind, title, audience, locale, demand_object_id, decision_id)
    values (p->>'slug', p->>'kind', p->>'title', coalesce(p->>'audience', 'unknown'), coalesce(p->>'locale', 'en'), nullif(p->>'demand_object_id', '')::uuid, nullif(p->>'decision_id', '')::uuid)
    returning id into v_id;
  exception when unique_violation then raise exception 'growth:slug_taken' using errcode = 'P0001';
  end;
  v_resp := jsonb_build_object('assetId', v_id);
  return growth_idem_store('create_content_asset', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_create_content_version(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_asset uuid := (growth_need(p, 'asset_id'))::uuid; v_id uuid; v_ver int; s jsonb; v_resp jsonb;
begin
  v_prev := growth_idem_check('create_content_version', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'title'); perform growth_need(p, 'body');
  perform 1 from growth_content_assets where id = v_asset for update;
  if not found then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  select coalesce(max(version), 0) + 1 into v_ver from growth_content_versions where asset_id = v_asset;
  insert into growth_content_versions (asset_id, version, title, summary, body) values (v_asset, v_ver, p->>'title', p->>'summary', p->>'body') returning id into v_id;
  for s in select * from jsonb_array_elements(coalesce(p->'sources', '[]'::jsonb)) loop
    insert into growth_content_sources (version_id, source_type, ref, url, note)
    values (v_id, growth_need(s, 'source_type'), growth_need(s, 'ref'), nullif(s->>'url', ''), s->>'note') on conflict do nothing;
  end loop;
  v_resp := jsonb_build_object('versionId', v_id, 'version', v_ver, 'sources', (select count(*) from growth_content_sources where version_id = v_id));
  return growth_idem_store('create_content_version', p_key, v_hash, v_resp);
end $$;

-- Approval requires at least one grounding source (an opportunity cycle, an official URL or an internal page). A growth
-- signal alone shows demand, not that a claim is true, so it does not count.
create or replace function public.growth_api_approve_content_version(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid := (growth_need(p, 'version_id'))::uuid; v_status text; v_resp jsonb;
begin
  v_prev := growth_idem_check('approve_content_version', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'approved_by');
  select status into v_status from growth_content_versions where id = v_id for update;
  if v_status is null then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  if v_status not in ('draft', 'review') then raise exception 'growth:bad_transition' using errcode = 'P0001'; end if;
  if not exists (select 1 from growth_content_sources where version_id = v_id and source_type in ('opportunity_cycle', 'official_url', 'internal_page')) then
    raise exception 'growth:unsourced_content' using errcode = 'P0001';
  end if;
  update growth_content_versions set status = 'approved', approved_at = now(), approved_by = p->>'approved_by' where id = v_id;
  v_resp := jsonb_build_object('versionId', v_id, 'status', 'approved');
  return growth_idem_store('approve_content_version', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_record_internal_link(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_internal_link', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  insert into growth_internal_links (from_asset_id, to_path, anchor_text, rel_kind)
  values ((growth_need(p, 'from_asset_id'))::uuid, growth_need(p, 'to_path'), growth_need(p, 'anchor_text'), coalesce(p->>'rel_kind', 'related'))
  on conflict (from_asset_id, to_path) do update set anchor_text = excluded.anchor_text, rel_kind = excluded.rel_kind
  returning id into v_id;
  v_resp := jsonb_build_object('linkId', v_id);
  return growth_idem_store('record_internal_link', p_key, v_hash, v_resp);
end $$;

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
  on conflict (content_version_id, channel, scheduled_for) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from growth_distribution_jobs where content_version_id = v_ver and channel = p->>'channel' and scheduled_for = v_when;
    v_created := false;
  end if;
  v_resp := jsonb_build_object('jobId', v_id, 'created', v_created);
  return growth_idem_store('enqueue_distribution_job', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_next_distribution_jobs(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('id', j.id, 'channel', j.channel, 'status', j.status, 'scheduledFor', j.scheduled_for, 'contentVersionId', j.content_version_id,
             'attempts', j.attempts, 'payload', j.payload) x
    from growth_distribution_jobs j where j.status in ('queued', 'failed') and j.scheduled_for <= now() and j.attempts < 5
    order by j.scheduled_for, j.id limit least(coalesce((p->>'limit')::int, 20), 100)) q);
end $$;

create or replace function public.growth_api_record_distribution_result(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_job uuid := (growth_need(p, 'job_id'))::uuid; v_out text := growth_need(p, 'outcome'); v_id uuid; v_resp jsonb; v_ver uuid;
begin
  v_prev := growth_idem_check('record_distribution_result', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select content_version_id into v_ver from growth_distribution_jobs where id = v_job for update;
  if v_ver is null then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  insert into growth_distribution_results (job_id, outcome, external_ref, metrics, error)
  values (v_job, v_out, nullif(p->>'external_ref', ''), coalesce(p->'metrics', '{}'::jsonb), left(p->>'error', 1000)) returning id into v_id;
  if v_out = 'sent' then
    update growth_distribution_jobs set status = 'sent', attempts = attempts + 1, updated_at = now() where id = v_job;
    update growth_content_versions set status = 'published' where id = v_ver and status = 'approved';
  elsif v_out = 'failed' then
    update growth_distribution_jobs set status = 'failed', attempts = attempts + 1, updated_at = now() where id = v_job;
  end if;
  v_resp := jsonb_build_object('resultId', v_id);
  return growth_idem_store('record_distribution_result', p_key, v_hash, v_resp);
end $$;

-- ───────────────────────── partners, outreach, experiments, referral aggregates ─────────────────────────
create or replace function public.growth_api_upsert_partner(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('upsert_partner', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  insert into growth_partners (slug, name, kind, status, public_url, notes)
  values (growth_need(p, 'slug'), growth_need(p, 'name'), growth_need(p, 'kind'), coalesce(p->>'status', 'prospect'), nullif(p->>'public_url', ''), p->>'notes')
  on conflict (slug) do update set name = excluded.name, kind = excluded.kind, status = excluded.status,
      public_url = coalesce(excluded.public_url, growth_partners.public_url), notes = coalesce(excluded.notes, growth_partners.notes), updated_at = now()
  returning id into v_id;
  v_resp := jsonb_build_object('partnerId', v_id);
  return growth_idem_store('upsert_partner', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_record_outreach(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_partner uuid; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_outreach', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select id into v_partner from growth_partners where slug = growth_need(p, 'partner_slug');
  if v_partner is null then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  insert into growth_outreach (partner_id, outreach_key, channel, status, decision_id, summary, sent_at, replied_at)
  values (v_partner, growth_need(p, 'outreach_key'), growth_need(p, 'channel'), coalesce(p->>'status', 'planned'), nullif(p->>'decision_id', '')::uuid,
          p->>'summary', (p->>'sent_at')::timestamptz, (p->>'replied_at')::timestamptz)
  on conflict (outreach_key) do update set status = excluded.status, summary = coalesce(excluded.summary, growth_outreach.summary),
      sent_at = coalesce(excluded.sent_at, growth_outreach.sent_at), replied_at = coalesce(excluded.replied_at, growth_outreach.replied_at), updated_at = now()
  returning id into v_id;
  v_resp := jsonb_build_object('outreachId', v_id);
  return growth_idem_store('record_outreach', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_record_hypothesis(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_hypothesis', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  insert into growth_hypotheses (hyp_key, statement, demand_object_id, decision_id, status)
  values (growth_need(p, 'hyp_key'), growth_need(p, 'statement'), nullif(p->>'demand_object_id', '')::uuid, nullif(p->>'decision_id', '')::uuid, coalesce(p->>'status', 'open'))
  on conflict (hyp_key) do update set status = excluded.status, updated_at = now()
  returning id into v_id;
  v_resp := jsonb_build_object('hypothesisId', v_id);
  return growth_idem_store('record_hypothesis', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_record_experiment(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_experiment', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  insert into growth_experiments (exp_key, hypothesis_id, name, variants, primary_metric, min_sample, status, started_at, ended_at)
  values (growth_need(p, 'exp_key'), (growth_need(p, 'hypothesis_id'))::uuid, growth_need(p, 'name'), p->'variants', growth_need(p, 'primary_metric'),
          coalesce((p->>'min_sample')::int, 100), coalesce(p->>'status', 'planned'), (p->>'started_at')::timestamptz, (p->>'ended_at')::timestamptz)
  on conflict (exp_key) do update set status = excluded.status, started_at = coalesce(excluded.started_at, growth_experiments.started_at),
      ended_at = coalesce(excluded.ended_at, growth_experiments.ended_at), updated_at = now()
  returning id into v_id;
  v_resp := jsonb_build_object('experimentId', v_id);
  return growth_idem_store('record_experiment', p_key, v_hash, v_resp);
end $$;

-- Deterministic honesty rule: 'supports' / 'refutes' are refused when the sample is below the experiment's minimum.
create or replace function public.growth_api_record_experiment_outcome(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_exp uuid := (growth_need(p, 'experiment_id'))::uuid; v_min int; v_n int := (growth_need(p, 'sample_size'))::int;
        v_res text := growth_need(p, 'result'); v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_experiment_outcome', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select min_sample into v_min from growth_experiments where id = v_exp;
  if v_min is null then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  if v_res in ('supports', 'refutes') and v_n < v_min then raise exception 'growth:insufficient_sample' using errcode = 'P0001'; end if;
  insert into growth_experiment_outcomes (experiment_id, variant, metric, sample_size, metric_value, observed_on, result)
  values (v_exp, growth_need(p, 'variant'), growth_need(p, 'metric'), v_n, (growth_need(p, 'metric_value'))::numeric, (growth_need(p, 'observed_on'))::date, v_res)
  on conflict (experiment_id, variant, metric, observed_on) do nothing returning id into v_id;
  v_resp := jsonb_build_object('outcomeId', v_id, 'created', v_id is not null);
  return growth_idem_store('record_experiment_outcome', p_key, v_hash, v_resp);
end $$;

create or replace function public.growth_api_record_referral_event(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_du int := (p->>'distinct_referrers')::int; v_id uuid; v_resp jsonb;
begin
  v_prev := growth_idem_check('record_referral_event', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if v_du is null or v_du < growth_k_min() then
    return growth_idem_store('record_referral_event', p_key, v_hash, jsonb_build_object('suppressed', true, 'reason', 'k_anonymity', 'minimum', growth_k_min()));
  end if;
  insert into growth_referral_events (day, kind, channel, campaign, event_count, distinct_referrers)
  values ((growth_need(p, 'day'))::date, growth_need(p, 'kind'), coalesce(p->>'channel', 'unknown'), coalesce(p->>'campaign', ''), (growth_need(p, 'event_count'))::int, v_du)
  on conflict (day, kind, channel, campaign) do update set event_count = excluded.event_count, distinct_referrers = excluded.distinct_referrers
  returning id into v_id;
  v_resp := jsonb_build_object('referralEventId', v_id);
  return growth_idem_store('record_referral_event', p_key, v_hash, v_resp);
end $$;

-- ───────────────────────── audit and rate limiting (one audit row per HTTP call) ─────────────────────────
create or replace function public.growth_api_audit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  insert into growth_audit_log (verb, idem_key, outcome, http_status, request_hash, detail)
  values (left(growth_need(p, 'verb'), 80), left(p->>'idem_key', 128), growth_need(p, 'outcome'), (p->>'http_status')::int, left(p->>'request_hash', 64), coalesce(p->'detail', '{}'::jsonb))
  returning id into v_id;
  return jsonb_build_object('auditId', v_id);
end $$;

create or replace function public.growth_api_rate_count(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return jsonb_build_object('count', (select count(*) from growth_audit_log where at > now() - make_interval(secs => least(greatest(coalesce((p->>'window_seconds')::int, 60), 1), 3600))));
end $$;

-- ───────────────────────── ownership and grants: the safety boundary ─────────────────────────
grant create on schema public to growth_owner;  -- needed only for ALTER ... OWNER below; revoked at the end
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'growth\_api\_%' or p.proname in ('growth_need', 'growth_idem_check', 'growth_idem_store', 'growth_source', 'growth_cell', 'growth_run_state')) loop
    execute format('alter function %s owner to growth_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke create on schema public from growth_owner;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000023', '0069_growth_api') on conflict do nothing;
commit;

