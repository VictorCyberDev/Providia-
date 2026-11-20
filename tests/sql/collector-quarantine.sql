-- M00 collector quarantine contract. Run after migration 0138 in the local scratch
-- database only; DO NOT execute against production user data.
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.quarantine_fails(query text, pattern text)
returns boolean language plpgsql as $$
begin execute query; return false;
exception when others then return sqlerrm like pattern;
end $$;

do $$
declare r jsonb; r2 jsonb;
begin
  assert not has_function_privilege('anon','public.collector_quarantine_decide(text,text,text,text,text,text)','EXECUTE'), 'anon cannot edit quarantine';
  assert not has_function_privilege('authenticated','public.collector_quarantine_decide(text,text,text,text,text,text)','EXECUTE'), 'authenticated cannot edit quarantine';
  assert has_function_privilege('service_role','public.collector_quarantine_decide(text,text,text,text,text,text)','EXECUTE'), 'service role can use audited API';
  assert not has_table_privilege('anon','public.collector_quarantine_cases','SELECT'), 'anonymous users cannot inspect editorial cases';
  assert not has_table_privilege('anon','public.collector_quarantine_events','INSERT'), 'anonymous users cannot forge audit events';

  insert into public.collected_opportunities
    (slug,status,record,official_key,title_key,deadline)
  values (
    'fixture-quarantine-cycle-2099','live',
    '{"slug":"fixture-quarantine-cycle-2099","title":"Fixture Funding 2099","deadline":"2099-12-31","officialUrl":"https://provider.example.edu/apply"}'::jsonb,
    'provider.example.edu/apply','fixture-funding-2099','2099-12-31'
  );

  r := public.collector_quarantine_decide(
    'fixture-quarantine-cycle-2099','quarantine','reviewer:primary','deadline_mismatch',
    'https://provider.example.edu/notice','The provider website contradicts the advertised application deadline.'
  );
  assert r->>'state' = 'open' and r->>'replayed' = 'false', 'first quarantine creates a case';
  assert (select status from public.collected_opportunities where slug='fixture-quarantine-cycle-2099')='quarantined', 'quarantine hides from live listing';
  assert (select count(*) from public.collector_quarantine_events where slug='fixture-quarantine-cycle-2099')=1, 'one append-only event';
  assert (select state from public.collector_quarantine_cases where slug='fixture-quarantine-cycle-2099')='open', 'case is open';

  r2 := public.collector_quarantine_decide(
    'fixture-quarantine-cycle-2099','quarantine','reviewer:primary','deadline_mismatch',
    'https://provider.example.edu/notice','Repeated webhook must not produce multiple case events.'
  );
  assert r2->>'replayed'='true', 'idempotent repeated quarantine';
  assert (select count(*) from public.collector_quarantine_events where slug='fixture-quarantine-cycle-2099')=1, 'no repeat event';

  assert pg_temp.quarantine_fails(
    $q$update public.collected_opportunities set status='live' where slug='fixture-quarantine-cycle-2099'$q$,
    '%collector:editorial_clearance_required%'), 'cannot publish with an open case';

  assert pg_temp.quarantine_fails(
    $q$select public.collector_quarantine_decide('fixture-quarantine-cycle-2099','clear','reviewer:primary','deadline_mismatch','https://provider.example.edu/current','The updated deadline is now confirmed by our editorial team.')$q$,
    '%collector:separate_reviewer_required%'), 'opening reviewer cannot clear';

  assert pg_temp.quarantine_fails(
    $q$select public.collector_quarantine_decide('fixture-quarantine-cycle-2099','clear','reviewer:second','deadline_mismatch','https://provider.example.edu/current','The updated deadline is now confirmed by our editorial team.')$q$,
    '%collector:canonical_cycle_required%'), 'separate reviewer without canonical strict evidence cannot clear';

  assert pg_temp.quarantine_fails(
    $q$delete from public.collector_quarantine_events where slug='fixture-quarantine-cycle-2099'$q$,
    '%append-only%'), 'event history cannot be erased';
  assert (select status from public.collected_opportunities where slug='fixture-quarantine-cycle-2099')='quarantined', 'refused clearance leaves listing hidden';
end;
$$;

rollback;
