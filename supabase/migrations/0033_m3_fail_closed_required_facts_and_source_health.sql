-- M3 fail-closed completion.
-- 1. Minimum verification facts include any consequential fact already known in current evidence.
-- 2. Any verified evidence source leaving ACTIVE invalidates strict verification; restoration never auto-verifies.

create or replace function private.m3_minimum_required_facts(p_cycle_id text)
returns text[]
language plpgsql
stable
set search_path = pg_catalog
as $$
declare
  v_opens_on date;
  v_application_url text;
  v_facts text[];
begin
  select c.opens_on, c.application_url
    into v_opens_on, v_application_url
  from public.opportunity_cycles c
  where c.id = p_cycle_id;

  if not found then
    return null;
  end if;

  select pg_catalog.array_agg(distinct q.fact order by q.fact)
    into v_facts
  from (
    values
      ('status'::text),
      ('deadline'::text),
      ('funding'::text),
      ('eligibility'::text),
      ('requirements'::text),
      ('official_url'::text)
    union all
    select 'opens_on'::text where v_opens_on is not null
    union all
    select 'application_url'::text where nullif(pg_catalog.btrim(v_application_url), '') is not null
    union all
    select e.fact_key
    from public.opportunity_fact_evidence e
    where e.cycle_id = p_cycle_id
      and e.fact_key = any(array[
        'status','opens_on','deadline','funding','eligibility','requirements',
        'language_requirements','application_url','official_url'
      ])
      and not exists (
        select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
      )
  ) as q(fact);

  return v_facts;
end;
$$;

revoke all on function private.m3_minimum_required_facts(text) from public, anon, authenticated;
grant execute on function private.m3_minimum_required_facts(text) to service_role;

create or replace function private.m3_update_source_health(
  p_source_id bigint,
  p_status text,
  p_checked_at timestamptz default null,
  p_available_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_old_status text;
  v_cycle_id text;
  v_checked_at timestamptz := coalesce(p_checked_at, pg_catalog.now());
begin
  if p_status not in ('active','unavailable','redirected','retired') then
    raise exception 'Unsupported source status %', p_status;
  end if;

  select s.status into v_old_status
  from public.opportunity_sources s
  where s.id = p_source_id
  for update;
  if v_old_status is null then
    raise exception 'Unknown source %', p_source_id;
  end if;

  update public.opportunity_sources
  set status = p_status,
      last_checked_at = v_checked_at,
      last_available_at = case
        when p_status = 'active' then coalesce(p_available_at, v_checked_at)
        else last_available_at
      end,
      updated_at = pg_catalog.now()
  where id = p_source_id;

  if v_old_status = 'active' and p_status <> 'active' then
    for v_cycle_id in
      select distinct st.cycle_id
      from public.opportunity_cycle_editorial_state st
      join public.opportunity_fact_evidence e on e.cycle_id = st.cycle_id
      where st.strict_verified
        and e.source_id = p_source_id
        and e.fact_key = any(st.verified_fact_keys)
        and e.evidence_status = 'supported'
        and e.review_state = 'verified'
        and not exists (
          select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
        )
    loop
      perform private.m3_transition_cycle(
        v_cycle_id,
        'source_unavailable',
        'system',
        null,
        'Verified evidence source is no longer active (' || p_status || '): source_id=' || p_source_id::text
      );
    end loop;
  end if;

  -- A source returning to active only updates source health. It never restores strict_verified;
  -- the cycle must pass the normal editorial review + strict verification gate again.
end;
$$;

revoke all on function private.m3_update_source_health(bigint,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function private.m3_update_source_health(bigint,text,timestamptz,timestamptz) to service_role;
