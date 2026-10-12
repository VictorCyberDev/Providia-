\set ON_ERROR_STOP on

create or replace function pg_temp.assert_true(p_condition boolean, p_message text)
returns void
language plpgsql
as $$
begin
  if not coalesce(p_condition, false) then
    raise exception 'M3 acceptance assertion failed: %', p_message;
  end if;
end
$$;

-- M3 must initialize every pre-existing M2 cycle without inheriting legacy verification.
select pg_temp.assert_true(
  (select count(*) = 2 from public.opportunity_cycle_editorial_state),
  'all pre-existing M2 cycles receive an M3 editorial projection'
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state = 'discovered'
   from public.opportunity_cycle_editorial_state
   where cycle_id = 'cycle:programme-one-2027'),
  'legacy source_confirmed state is not promoted to strict M3 verification'
);

-- All M3 public tables are RLS-protected and remain server-only.
select pg_temp.assert_true(
  (select count(*) = 7
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = any(array[
       'opportunity_sources','opportunity_source_snapshots','opportunity_cycle_editorial_state',
       'opportunity_editorial_events','opportunity_fact_evidence','opportunity_change_events',
       'opportunity_change_reviews'
     ])
     and c.relrowsecurity),
  'RLS is enabled on every M3 public table'
);
select pg_temp.assert_true(
  not pg_catalog.has_table_privilege('anon','public.opportunity_sources','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.opportunity_sources','SELECT'),
  'browser roles cannot read M3 source data'
);
select pg_temp.assert_true(
  pg_catalog.has_table_privilege('service_role','public.opportunity_cycle_editorial_state','SELECT')
  and not pg_catalog.has_table_privilege('service_role','public.opportunity_cycle_editorial_state','UPDATE')
  and not pg_catalog.has_table_privilege('service_role','public.opportunity_fact_evidence','INSERT')
  and not pg_catalog.has_table_privilege('service_role','public.opportunity_change_events','INSERT'),
  'strict projections and audit history are function-owned'
);
select pg_temp.assert_true(
  pg_catalog.has_schema_privilege('service_role','private','USAGE')
  and not pg_catalog.has_schema_privilege('anon','private','USAGE')
  and not pg_catalog.has_schema_privilege('authenticated','private','USAGE'),
  'private helper schema is server-only'
);
select pg_temp.assert_true(
  pg_catalog.has_function_privilege('service_role','private.m3_verify_cycle(text,text[],text,text)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','private.m3_verify_cycle(text,text[],text,text)','EXECUTE')
  and not pg_catalog.has_function_privilege('authenticated','private.m3_verify_cycle(text,text[],text,text)','EXECUTE'),
  'strict verifier is executable only by trusted server role'
);

create temp table m3_test_ids(key text primary key, id bigint not null);

with inserted as (
  insert into public.opportunity_sources(
    provider_id, programme_id, cycle_id, url, normalized_url, source_type, tier, is_official
  ) values (
    'provider:provider-one',
    'programme:provider-one:programme-one',
    'cycle:programme-one-2027',
    'https://example.org/programme-one',
    'https://example.org/programme-one',
    'official_owner', 1, true
  ) returning id
)
insert into m3_test_ids select 'source_primary', id from inserted;

with inserted as (
  insert into public.opportunity_source_snapshots(
    source_id, content_hash, structured_hash, fetched_at, http_status, available, extractor_version, structured_payload
  )
  select id, repeat('a',64), repeat('b',64), clock_timestamp(), 200, true, 'm3-acceptance',
         '{"status":"live","deadline":"2027-12-31"}'::jsonb
  from m3_test_ids where key = 'source_primary'
  returning id
)
insert into m3_test_ids select 'snapshot_initial', id from inserted;

-- Source identity/classification cannot be rewritten in place.
do $$
begin
  begin
    update public.opportunity_sources
    set tier = 2
    where id = (select id from m3_test_ids where key = 'source_primary');
    raise exception 'expected immutable source classification rejection';
  exception
    when others then
      if position('source identity/classification is immutable' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

-- Move through the controlled editorial lifecycle.
select private.m3_transition_cycle('cycle:programme-one-2027','source_captured','editorial','reviewer-1','source captured');
select private.m3_transition_cycle('cycle:programme-one-2027','structured','editorial','reviewer-1','facts structured');
select private.m3_transition_cycle('cycle:programme-one-2027','editorial_review','editorial','reviewer-1','ready for review');

-- Reviewed evidence requires an actor identity.
do $$
begin
  begin
    perform private.m3_record_fact_evidence(
      'cycle:programme-one-2027','deadline',to_jsonb('2027-12-31'::text),
      (select id from m3_test_ids where key = 'source_primary'),
      (select id from m3_test_ids where key = 'snapshot_initial'),
      'supported','verified',null,'missing actor must fail',null
    );
    raise exception 'expected missing actor rejection';
  exception
    when others then
      if position('requires an editorial actor reference' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

insert into m3_test_ids values (
  'e_status',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','status',to_jsonb('live'::text),
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    'supported','verified','reviewer-1','initial evidence',null
  )
);
insert into m3_test_ids values (
  'e_deadline_v1',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','deadline',to_jsonb('2027-12-31'::text),
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    'supported','verified','reviewer-1','initial evidence',null
  )
);
insert into m3_test_ids values (
  'e_funding',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','funding','{"type":"full"}'::jsonb,
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    'supported','verified','reviewer-1','initial evidence',null
  )
);
insert into m3_test_ids values (
  'e_eligibility',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','eligibility','{"countries":["NG"]}'::jsonb,
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    'supported','verified','reviewer-1','initial evidence',null
  )
);
insert into m3_test_ids values (
  'e_requirements',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','requirements','["passport"]'::jsonb,
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    'supported','verified','reviewer-1','initial evidence',null
  )
);
insert into m3_test_ids values (
  'e_official_url',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','official_url',to_jsonb('https://example.org/programme-one'::text),
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    'supported','verified','reviewer-1','initial evidence',null
  )
);

select pg_temp.assert_true(
  (select fact_hash = private.m3_fact_hash(fact_value) and length(fact_hash) = 64
   from public.opportunity_fact_evidence
   where id = (select id from m3_test_ids where key='e_deadline_v1')),
  'fact hashes are server-computed SHA-256 values'
);

-- A caller cannot weaken the minimum verification fact set.
do $$
begin
  begin
    perform private.m3_verify_cycle(
      'cycle:programme-one-2027',array['deadline']::text[],'reviewer-1','under-specified verification must fail'
    );
    raise exception 'expected under-specified verification rejection';
  exception
    when others then
      if position('fact set is incomplete' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

select private.m3_verify_cycle(
  'cycle:programme-one-2027',
  array['status','deadline','funding','eligibility','requirements','official_url']::text[],
  'reviewer-1',
  'initial strict verification'
);

select pg_temp.assert_true(
  (select strict_verified and editorial_state='verified' and evidence_density=1
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'complete reviewed evidence grants strict verification'
);
select pg_temp.assert_true(
  (select verification_state='verified' and change_state='unchanged'
   from public.opportunity_cycles where id='cycle:programme-one-2027'),
  'strict verification projects consistently into the M2 cycle row'
);
select pg_temp.assert_true(
  (select jsonb_array_length(evidence_refs)=6
   from public.opportunity_editorial_events
   where cycle_id='cycle:programme-one-2027' and event_type='verification'
   order by created_at desc,id desc limit 1),
  'verification event records the exact evidence basis'
);

-- Evidence from a source that was not used by the latest verification basis must not revoke it.
with inserted as (
  insert into public.opportunity_sources(
    provider_id, programme_id, cycle_id, url, normalized_url, source_type, tier, is_official
  ) values (
    'provider:provider-one',
    'programme:provider-one:programme-one',
    'cycle:programme-one-2027',
    'https://apply.example.org/programme-one',
    'https://apply.example.org/programme-one',
    'official_application', 1, true
  ) returning id
)
insert into m3_test_ids select 'source_alternate', id from inserted;

with inserted as (
  insert into public.opportunity_source_snapshots(
    source_id, content_hash, fetched_at, http_status, available, extractor_version, structured_payload
  )
  select id, repeat('c',64), clock_timestamp(), 200, true, 'm3-acceptance',
         '{"deadline":"2027-12-31"}'::jsonb
  from m3_test_ids where key='source_alternate'
  returning id
)
insert into m3_test_ids select 'snapshot_alternate', id from inserted;

perform private.m3_record_fact_evidence(
  'cycle:programme-one-2027','deadline',to_jsonb('2027-12-31'::text),
  (select id from m3_test_ids where key='source_alternate'),
  (select id from m3_test_ids where key='snapshot_alternate'),
  'supported','verified','reviewer-2','alternate evidence not in verification basis',null
);

select private.m3_update_source_health(
  (select id from m3_test_ids where key='source_alternate'),
  'unavailable',clock_timestamp(),null
);
select pg_temp.assert_true(
  (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'an unused alternate source becoming unavailable does not revoke strict verification'
);

-- A material change must fail closed and cannot be downgraded by the caller.
with inserted as (
  insert into public.opportunity_source_snapshots(
    source_id, content_hash, structured_hash, fetched_at, http_status, available, extractor_version, structured_payload
  )
  select id, repeat('d',64), repeat('e',64), clock_timestamp(), 200, true, 'm3-acceptance',
         '{"status":"live","deadline":"2028-01-31"}'::jsonb
  from m3_test_ids where key='source_primary'
  returning id
)
insert into m3_test_ids select 'snapshot_changed', id from inserted;

insert into m3_test_ids values (
  'change_deadline',
  private.m3_record_change(
    'cycle:programme-one-2027',
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_initial'),
    (select id from m3_test_ids where key='snapshot_changed'),
    'deadline',to_jsonb('2027-12-31'::text),to_jsonb('2028-01-31'::text),
    'deadline','minor'
  )
);

select pg_temp.assert_true(
  (select materiality='material' from public.opportunity_change_events
   where id=(select id from m3_test_ids where key='change_deadline')),
  'consequential change materiality is derived by the database, not trusted from caller input'
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='reverify_required'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'material change revokes strict verification'
);
select pg_temp.assert_true(
  (select verification_state='needs_review' and change_state='review_required'
   from public.opportunity_cycles where id='cycle:programme-one-2027'),
  'material change fails closed in the M2 projection'
);

-- Pre-change evidence cannot satisfy the re-verification gate.
do $$
begin
  begin
    perform private.m3_verify_cycle(
      'cycle:programme-one-2027',
      array['status','deadline','funding','eligibility','requirements','official_url']::text[],
      'reviewer-1','stale evidence must fail'
    );
    raise exception 'expected stale evidence rejection';
  exception
    when others then
      if position('post-change reviewed official evidence snapshot' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

insert into m3_test_ids values (
  'e_deadline_v2',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','deadline',to_jsonb('2028-01-31'::text),
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_changed'),
    'supported','verified','reviewer-1','fresh post-change evidence',null
  )
);

select private.m3_verify_cycle(
  'cycle:programme-one-2027',
  array['status','deadline','funding','eligibility','requirements','official_url']::text[],
  'reviewer-1','reverified after material change'
);
select pg_temp.assert_true(
  (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'fresh reviewed evidence restores strict verification'
);
select pg_temp.assert_true(
  exists(
    select 1 from public.opportunity_change_reviews
    where change_event_id=(select id from m3_test_ids where key='change_deadline')
      and review_state='resolved'
  ),
  'successful strict re-verification appends a terminal change resolution'
);

-- Correcting evidence that was actually used by the latest verification invalidates that basis.
with inserted as (
  insert into public.opportunity_source_snapshots(
    source_id, content_hash, fetched_at, http_status, available, extractor_version, structured_payload
  )
  select id, repeat('f',64), clock_timestamp(), 200, true, 'm3-acceptance',
         '{"deadline":"2028-02-15"}'::jsonb
  from m3_test_ids where key='source_primary'
  returning id
)
insert into m3_test_ids select 'snapshot_corrected', id from inserted;

insert into m3_test_ids values (
  'e_deadline_v3',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','deadline',to_jsonb('2028-02-15'::text),
    (select id from m3_test_ids where key='source_primary'),
    (select id from m3_test_ids where key='snapshot_corrected'),
    'supported','verified','reviewer-1','correction of verification-basis evidence',
    (select id from m3_test_ids where key='e_deadline_v2')
  )
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='reverify_required'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'correction of used verification-basis evidence immediately revokes strict verification'
);

select private.m3_verify_cycle(
  'cycle:programme-one-2027',
  array['status','deadline','funding','eligibility','requirements','official_url']::text[],
  'reviewer-1','verified after correction'
);

-- A source actually used in the latest strict basis leaving ACTIVE must fail closed.
select private.m3_update_source_health(
  (select id from m3_test_ids where key='source_primary'),
  'unavailable',clock_timestamp(),null
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='source_unavailable'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'latest verification-basis source health invalidates strict verification'
);
select pg_temp.assert_true(
  (select verification_state='source_unavailable'
   from public.opportunity_cycles where id='cycle:programme-one-2027'),
  'source-health failure is projected fail-closed into M2'
);

select private.m3_update_source_health(
  (select id from m3_test_ids where key='source_primary'),
  'active',clock_timestamp(),clock_timestamp()
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='source_unavailable'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'source recovery never auto-restores verification'
);

-- Append-only history cannot be rewritten even by the database owner.
do $$
begin
  begin
    update public.opportunity_source_snapshots
    set http_status = 204
    where id=(select id from m3_test_ids where key='snapshot_initial');
    raise exception 'expected append-only snapshot rejection';
  exception
    when others then
      if position('M3 history is append-only' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

-- A source scoped to one cycle cannot be used as provenance for another cycle.
do $$
begin
  begin
    perform private.m3_record_fact_evidence(
      'cycle:programme-one-2028','deadline',to_jsonb('2028-12-31'::text),
      (select id from m3_test_ids where key='source_primary'),
      (select id from m3_test_ids where key='snapshot_corrected'),
      'supported','unreviewed',null,'cross-cycle scope must fail',null
    );
    raise exception 'expected provenance scope rejection';
  exception
    when others then
      if position('source does not apply to this cycle' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

-- Publication cannot shortcut strict verification.
do $$
begin
  begin
    perform private.m3_transition_cycle(
      'cycle:programme-one-2028','published','editorial','reviewer-2','publication shortcut must fail'
    );
    raise exception 'expected publication shortcut rejection';
  exception
    when others then
      if position('Publication transition requires prior strict verification' in sqlerrm) = 0 then
        raise;
      end if;
  end;
end
$$;

select 'M3_DATABASE_ACCEPTANCE_PASS' as result;
