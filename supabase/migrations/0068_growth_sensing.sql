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
