-- Grants and results of the 0096 read models. Client roles cannot read them; the service role can; numbers are right.
\set ON_ERROR_STOP on
begin;

insert into public.opportunity_providers (id, slug, name) values ('provider:vw', 'vw', 'VW');
insert into public.opportunity_programmes (id, provider_id, slug, name) values ('programme:vw:p', 'provider:vw', 'p', 'P');
insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline, status)
values ('cycle:vw-1', 'programme:vw:p', '1', 'vw-1', 'VW 1', 'https://apply.vw.org/call', current_date + 20, 'live'),
       ('cycle:vw-2', 'programme:vw:p', '2', 'vw-2', 'VW 2', 'https://apply.vw.org/two', current_date + 20, 'live');

do $$
declare o record; r jsonb; sid bigint;
begin
  select * into o from public.provenance_source_overview;
  assert o.sources_total = 0 and o.never_checked = 0 and o.oldest_check_at is null and o.due_for_recheck = 0, 'empty database: zeros and no oldest check';

  r := public.source_record_recheck('cycle:vw-1', 'https://apply.vw.org/call', 'https://apply.vw.org/call', repeat('a', 64), 200, true, null, 'none', 'healthy', '[]', '[]', '{}', 'facts-1');
  sid := (r->>'sourceId')::bigint;
  insert into public.opportunity_sources (cycle_id, url, normalized_url, source_type, tier, is_official) values ('cycle:vw-2', 'https://apply.vw.org/two', 'https://apply.vw.org/two', 'official_owner', 1, true);

  select * into o from public.provenance_source_overview;
  assert o.sources_total = 2 and o.sources_active = 2, 'two active sources';
  assert o.never_checked = 1, 'the unchecked source is counted as never checked';
  assert o.health_healthy = 1 and o.active_without_health = 1, 'health counted; the source with no health row is surfaced, not hidden';
  assert o.oldest_check_at is not null, 'oldest check is known';
  assert o.due_for_recheck = 1, 'only the never-checked source of a live cycle is due';

  update public.opportunity_sources set last_checked_at = now() - interval '3 days' where id = sid;
  select * into o from public.provenance_source_overview;
  assert o.due_for_recheck = 2, 'a source not checked for 3 days is due';

  update public.opportunity_cycle_editorial_state set strict_verified = true, editorial_state = 'verified', verified_at = now() where cycle_id = 'cycle:vw-1';
  assert (select count(*) from public.provenance_stale_verification where cycle_id = 'cycle:vw-1') = 0, 'a source checked 3 days ago is not stale';
  update public.opportunity_sources set last_checked_at = now() - interval '40 days' where id = sid;
  assert (select count(*) from public.provenance_stale_verification where cycle_id = 'cycle:vw-1') = 1, 'a verified cycle whose source was last checked 40 days ago is stale';
end $$;
rollback;

begin;
-- Client roles have no access to either view, even though the underlying tables are RLS protected.
set local role anon;
do $$ begin
  begin perform 1 from public.provenance_source_overview; raise exception 'anon read the overview';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.provenance_stale_verification; raise exception 'anon read the stale list';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
do $$ begin
  begin perform 1 from public.provenance_source_overview; raise exception 'authenticated read the overview';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.provenance_stale_verification; raise exception 'authenticated read the stale list';
  exception when insufficient_privilege then null; end;
end $$;
set local role service_role;
do $$ begin perform 1 from public.provenance_source_overview; perform 1 from public.provenance_stale_verification; end $$;
rollback;
select 'provenance-views: all expectations held' as result;
