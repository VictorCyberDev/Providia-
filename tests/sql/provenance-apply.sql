-- Functional tests for 0097 public.provenance_apply_correction: an accepted correction becomes REVIEWED evidence through the M3 gate,
-- never verified, never an edit of the listing, only from an official source of the same listing, idempotent, service role only.
\set ON_ERROR_STOP on
begin;

insert into public.opportunity_providers (id, slug, name) values ('provider:ap', 'ap', 'AP'), ('provider:aq', 'aq', 'AQ');
insert into public.opportunity_programmes (id, provider_id, slug, name) values ('programme:ap:p', 'provider:ap', 'p', 'P'), ('programme:aq:p', 'provider:aq', 'p', 'P');
insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline)
values ('cycle:ap-1', 'programme:ap:p', '1', 'ap-1', 'AP 1', 'https://apply.ap.org/call', current_date + 20),
       ('cycle:aq-1', 'programme:aq:p', '1', 'aq-1', 'AQ 1', 'https://apply.aq.org/call', current_date + 20);

create function pg_temp.fails(sql text, pattern text) returns boolean language plpgsql as $$
begin execute sql; return false;
exception when others then return sqlerrm like pattern; end $$;

do $$
declare r jsonb; sid bigint; sid_aq bigint; corr bigint; corr2 bigint; flag bigint; ev bigint; ev2 bigint; snap bigint;
begin
  r := public.source_record_recheck('cycle:ap-1', 'https://apply.ap.org/call', 'https://apply.ap.org/call', repeat('a', 64), 200, true, null, 'none', 'healthy', '[]', '[]', '{}', 'facts-1');
  sid := (r->>'sourceId')::bigint;
  select id into snap from public.opportunity_source_snapshots where source_id = sid order by id desc limit 1;
  r := public.source_record_recheck('cycle:aq-1', 'https://apply.aq.org/call', 'https://apply.aq.org/call', repeat('b', 64), 200, true, null, 'none', 'healthy', '[]', '[]', '{}', 'facts-1');
  sid_aq := (r->>'sourceId')::bigint;

  corr := public.source_submit_correction('provider:ap', 'cycle:ap-1', 'deadline', to_jsonb((current_date + 40)::text), 'https://ap.org/news', null, 'extended');
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, 'editor:a', 'note')$q$, corr, sid), '%only an accepted correction%'), 'a submitted claim cannot be applied';
  perform public.source_review_correction(corr, 'under_review', 'editor:a', null);
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, 'editor:a', 'note')$q$, corr, sid), '%only an accepted correction%'), 'a claim under review cannot be applied';
  flag := public.source_review_correction(corr, 'accepted', 'editor:a', 'Extension confirmed on the news page');
  assert flag is not null, 'accepting opened a flag';

  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, '', 'note')$q$, corr, sid), '%actor and a note%'), 'actor required';
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, 'editor:a', '')$q$, corr, sid), '%actor and a note%'), 'note required';
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, 'editor:a', 'note')$q$, corr, sid_aq), '%does not belong%'), 'a source of another listing is refused (IDOR)';
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, 999999, null, 'editor:a', 'note')$q$, corr), '%Unknown source%'), 'unknown source';
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, 999999, 'editor:a', 'note')$q$, corr, sid), '%snapshot does not belong%'), 'snapshot must belong to the source';
  assert pg_temp.fails($q$select public.provenance_apply_correction(999999, 1, null, 'editor:a', 'note')$q$, '%Unknown correction%'), 'unknown correction';
  assert (select count(*) from public.opportunity_fact_evidence) = 0, 'refusals wrote no evidence';

  -- a community (tier 4) source is not acceptable evidence for a correction
  insert into public.opportunity_sources (cycle_id, url, normalized_url, source_type, tier, is_official) values ('cycle:ap-1', 'https://blog.example.com/x', 'https://blog.example.com/x', 'community_discovery', 4, false);
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, 'editor:a', 'note')$q$, corr, (select id from public.opportunity_sources where tier = 4 and cycle_id = 'cycle:ap-1')), '%official source%'), 'tier 4 evidence refused';

  ev := public.provenance_apply_correction(corr, sid, snap, 'editor:a', 'Official page states the new deadline');
  assert ev is not null, 'applied';
  assert (select evidence_status = 'supported' and review_state = 'reviewed' and verified_at is null and cycle_id = 'cycle:ap-1' and fact_key = 'deadline' and source_id = sid from public.opportunity_fact_evidence where id = ev), 'recorded as reviewed, supported, NOT verified';
  assert (select deadline from public.opportunity_cycles where id = 'cycle:ap-1') = current_date + 20, 'the listing fact is not edited';
  assert (select not strict_verified from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:ap-1'), 'strict verification untouched';
  assert (select flag_state = 'cleared' and cleared_by = 'editor:a' from public.source_fact_flags where id = flag), 'the correction''s own flag is cleared with the editor as actor';
  assert (select count(*) from public.source_audit_log where subject_type = 'correction' and subject_id = corr::text and action = 'applied') = 1, 'audited once';

  -- idempotent
  ev2 := public.provenance_apply_correction(corr, sid, snap, 'editor:a', 'again');
  assert ev2 = ev, 'applying twice returns the first evidence id';
  assert (select count(*) from public.opportunity_fact_evidence) = 1, 'and writes no second row';
  assert (select count(*) from public.source_audit_log where subject_type = 'correction' and subject_id = corr::text and action = 'applied') = 1, 'and no second audit row';

  -- a correction naming no listing is never applied
  corr2 := public.source_submit_correction('provider:ap', null, 'provider', '"AP Foundation"', null, null, null);
  perform public.source_review_correction(corr2, 'under_review', 'editor:a', null);
  perform public.source_review_correction(corr2, 'accepted', 'editor:a', 'fine');
  assert pg_temp.fails(format($q$select public.provenance_apply_correction(%s, %s, null, 'editor:a', 'note')$q$, corr2, sid), '%names no listing%'), 'no listing, no evidence';
end $$;

set local role anon;
do $$ begin
  begin perform public.provenance_apply_correction(1, 1, null, 'x', 'y'); raise exception 'anon applied a correction';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
do $$ begin
  begin perform public.provenance_apply_correction(1, 1, null, 'x', 'y'); raise exception 'authenticated applied a correction';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'provenance-apply: all expectations held' as result;
