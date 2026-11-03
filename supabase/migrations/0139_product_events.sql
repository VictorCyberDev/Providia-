-- 0139 Account-linked product events (activation funnel, D1/D3/D7/D30, return attribution).
--
-- Why a new table: analytics_events (0013) is deliberately NOT linked to a person (daily-salted visitor hash). Retention and
-- activation need an account id, so this is separate, consent-gated by the client (optional "anonImprove" choice), RLS-locked,
-- and written only through record_product_event(), which allow-lists event names and caps payload size.
-- Dependencies: auth.users. Safe to re-run. Rollback: drop function public.record_product_event; drop table public.product_events;

create table if not exists public.product_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  props jsonb not null default '{}'::jsonb,
  return_source text,
  at timestamptz not null default now(),
  constraint product_events_props_obj check (jsonb_typeof(props) = 'object'),
  constraint product_events_return check (return_source is null or return_source in ('email','push','ambassador','referral','direct','saved_deadline','new_match'))
);
create index if not exists product_events_user_at on public.product_events (user_id, at);
create index if not exists product_events_name_at on public.product_events (name, at);
alter table public.product_events enable row level security;
-- No policies for authenticated/anon: nobody reads or writes the table directly. Admin reads use the service role.
revoke all on public.product_events from anon, authenticated;

create or replace function public.record_product_event(p_name text, p_props jsonb default '{}'::jsonb, p_return text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return false; end if;
  if p_name not in ('signup_started','signup_completed','education_country_confirmed','education_level_set','field_set','first_matches_rendered',
    'match_opened','eligibility_viewed','profile_requirement_requested','profile_requirement_completed','match_confidence_changed',
    'scholarship_saved','application_started','application_viewed','requirement_viewed','requirement_started','requirement_completed','document_added',
    'application_ready','application_submitted','session_returned','notification_opened','upgrade_viewed','plus_started') then
    return false;
  end if;
  if p_props is null or jsonb_typeof(p_props) <> 'object' or pg_column_size(p_props) > 1024 then p_props := '{}'::jsonb; end if;
  if (select count(*) from public.product_events where user_id = v_uid and at > now() - interval '1 minute') >= 120 then return false; end if;
  insert into public.product_events (user_id, name, props, return_source)
  values (v_uid, p_name, p_props, case when p_return in ('email','push','ambassador','referral','direct','saved_deadline','new_match') then p_return end);
  return true;
end $$;
revoke all on function public.record_product_event(text, jsonb, text) from public, anon;
grant execute on function public.record_product_event(text, jsonb, text) to authenticated;

-- Admin read model (service role only): activation funnel, the north-star rate and D1/D3/D7/D30 for activated vs not.
-- "Initial meaningful session" is approximated as the first 24 hours after signup. Only accounts that allowed account-linked
-- events appear in product_events, so the numbers describe those accounts, and the function says how many that is.
create or replace function public.product_activation_summary(p_days int default 30) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with s as (
    select u.id as user_id, u.created_at from auth.users u
    where u.created_at > now() - make_interval(days => least(greatest(p_days, 1), 400))
  ),
  first_day as (
    select s.user_id,
      coalesce(bool_or(e.name = 'first_matches_rendered'), false) as shown,
      coalesce(bool_or(e.name = 'match_opened'), false) as opened,
      coalesce(bool_or(e.name = 'scholarship_saved'), false) as saved,
      coalesce(bool_or(e.name = 'application_started'), false) as started
    from s left join public.product_events e on e.user_id = s.user_id and e.at < s.created_at + interval '24 hours'
    group by s.user_id
  ),
  measured as (select f.* from first_day f where exists (select 1 from public.product_events e where e.user_id = f.user_id)),
  act as (select user_id, (shown and saved) or started as activated from measured),
  ret as (
    select a.activated, n.d,
      count(distinct a.user_id) filter (where exists (
        select 1 from public.product_events e join s on s.user_id = e.user_id
        where e.user_id = a.user_id and (e.at at time zone 'utc')::date - (s.created_at at time zone 'utc')::date = n.d)) as retained,
      count(distinct a.user_id) as total
    from act a cross join (values (1), (3), (7), (30)) n(d)
    group by a.activated, n.d
  )
  select jsonb_build_object(
    'new_accounts', (select count(*) from s),
    'accounts_with_events', (select count(*) from measured),
    'early_activated', (select count(*) from measured where shown and saved),
    'deep_activated', (select count(*) from measured where started),
    'qualified_opportunity_activation', (select count(*) from measured where shown and opened and (saved or started)),
    'retention', coalesce((select jsonb_agg(jsonb_build_object('activated', activated, 'day', d, 'retained', retained, 'total', total) order by activated, d) from ret), '[]'::jsonb)
  )
$$;
revoke all on function public.product_activation_summary(int) from public, anon, authenticated;
grant execute on function public.product_activation_summary(int) to service_role;
