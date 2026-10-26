-- Functional test for public.m3_observe_source (0037). Run on a rehearsal database (scripts/rehearse-migrations.sh).
-- Fails (non-zero exit) on the first violated expectation. Rolls back everything it creates.
\set ON_ERROR_STOP on
begin;
insert into public.opportunity_providers (id, slug, name) values ('provider:t', 't', 'T');
insert into public.opportunity_programmes (id, provider_id, slug, name) values ('programme:t:p', 'provider:t', 'p', 'P');
insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline)
values ('cycle:t-1', 'programme:t:p', '1', 't-1', 'T 1', 'https://example.org/apply', current_date + 30);

do $$
declare r jsonb; h1 text := repeat('a', 64); h2 text := repeat('b', 64); st text; n int;
begin
  -- 1. first observation creates an official source and a snapshot; nothing to compare with yet
  r := public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h1, 200, true, '{"deadlineFound":true}', 'recheck-1');
  assert (r->>'changed')::boolean = false, 'first observation is not a change';
  select status into st from public.opportunity_sources where id = (r->>'sourceId')::bigint;
  assert st = 'active', 'source active after available observation';
  assert (select is_official and tier = 1 from public.opportunity_sources where id = (r->>'sourceId')::bigint), 'source is tier-1 official';

  -- 2. same content again: same source row, not a change
  r := public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h1, 200, true);
  assert (r->>'changed')::boolean = false, 'identical content is not a change';
  select count(*) into n from public.opportunity_sources where cycle_id = 'cycle:t-1';
  assert n = 1, 'one source per (cycle, url)';

  -- 3. different content: reported as changed; two snapshots became three
  r := public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h2, 200, true);
  assert (r->>'changed')::boolean = true, 'different content is a change';
  select count(*) into n from public.opportunity_source_snapshots where source_id = (r->>'sourceId')::bigint;
  assert n = 3, 'every observation is kept';

  -- 4. one or two failures never mark the source unavailable; the third consecutive one does
  perform public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h2, 503, false);
  select status into st from public.opportunity_sources where cycle_id = 'cycle:t-1';
  assert st = 'active', 'one failure keeps the source active';
  perform public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h2, 503, false);
  select status into st from public.opportunity_sources where cycle_id = 'cycle:t-1';
  assert st = 'active', 'two failures keep the source active';
  perform public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h2, 503, false);
  select status into st from public.opportunity_sources where cycle_id = 'cycle:t-1';
  assert st = 'unavailable', 'three consecutive failures mark it unavailable';

  -- 5. recovery returns it to active, but a success after failures is a normal observation
  perform public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', h2, 200, true);
  select status into st from public.opportunity_sources where cycle_id = 'cycle:t-1';
  assert st = 'active', 'a successful check reactivates the source';

  -- 6. inputs are validated
  begin perform public.m3_observe_source('cycle:missing', 'https://example.org/x', 'https://example.org/x', h1, 200, true); assert false, 'unknown cycle accepted';
  exception when raise_exception then null; end;
  begin perform public.m3_observe_source('cycle:t-1', 'javascript:alert(1)', 'javascript:alert(1)', h1, 200, true); assert false, 'non-http URL accepted';
  exception when raise_exception then null; end;
  begin perform public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', 'nothex', 200, true); assert false, 'bad hash accepted';
  exception when raise_exception then null; end;

  -- 7. snapshots are append-only
  begin update public.opportunity_source_snapshots set http_status = 1; assert false, 'snapshot update allowed';
  exception when raise_exception then null; end;

  -- 8. it records observations only: no evidence, no verification
  assert (select count(*) from public.opportunity_fact_evidence) = 0, 'no fact evidence written';
  assert (select verification_state from public.opportunity_cycles where id = 'cycle:t-1') <> 'verified', 'cycle not verified by an observation';
end $$;

-- 9. clients cannot call it
set local role anon;
do $$ begin
  begin perform public.m3_observe_source('cycle:t-1', 'https://example.org/apply', 'https://example.org/apply', repeat('a', 64), 200, true); raise exception 'anon could execute';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'm3_observe_source: all expectations held' as result;
