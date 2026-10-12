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

-- Existing M2 cycles must receive non-verified M3 state.
select pg_temp.assert_true(
  (select count(*) = 2 from public.opportunity_cycle_editorial_state),
  'all M2 cycles are initialized'
);
select pg_temp.assert_true(
  (select editorial_state='discovered' and not strict_verified
   from public.opportunity_cycle_editorial_state
   where cycle_id='cycle:programme-one-2027'),
  'legacy verification is not inherited'
);

-- Server-only/RLS boundary.
select pg_temp.assert_true(
  (select count(*) = 7
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public'
     and c.relname = any(array[
       'opportunity_sources','opportunity_source_snapshots','opportunity_cycle_editorial_state',
       'opportunity_editorial_events','opportunity_fact_evidence','opportunity_change_events',
       'opportunity_change_reviews'
     ])
     and c.relrowsecurity),
  'RLS enabled on all M3 public tables'
);
select pg_temp.assert_true(
  not pg_catalog.has_table_privilege('anon','public.opportunity_sources','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.opportunity_sources','SELECT'),
  'browser roles cannot read M3 tables'
);
select pg_temp.assert_true(
  pg_catalog.has_table_privilege('service_role','public.opportunity_cycle_editorial_state','SELECT')
  and not pg_catalog.has_table_privilege('service_role','public.opportunity_cycle_editorial_state','UPDATE')
  and not pg_catalog.has_table_privilege('service_role','public.opportunity_fact_evidence','INSERT')
  and not pg_catalog.has_table_privilege('service_role','public.opportunity_change_events','INSERT'),
  'strict state and audit history are function-owned'
);
select pg_temp.assert_true(
  pg_catalog.has_schema_privilege('service_role','private','USAGE')
  and not pg_catalog.has_schema_privilege('anon','private','USAGE')
  and not pg_catalog.has_schema_privilege('authenticated','private','USAGE'),
  'private helper schema is server-only'
);
select pg_temp.assert_true(
  pg_catalog.has_function_privilege('service_role','private.m3_verify_cycle(text,text[],text,text)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','private.m3_verify_cycle(text,text[],text,text)','EXECUTE'),
  'strict verifier execute privilege is server-only'
);

create temp table m3_ids(key text primary key, id bigint not null);

with ins as (
  insert into public.opportunity_sources(
    provider_id,programme_id,cycle_id,url,normalized_url,source_type,tier,is_official
  ) values (
    'provider:provider-one','programme:provider-one:programme-one','cycle:programme-one-2027',
    'https://example.org/programme-one','https://example.org/programme-one','official_owner',1,true
  ) returning id
)
insert into m3_ids select 'source_primary',id from ins;

with ins as (
  insert into public.opportunity_source_snapshots(
    source_id,content_hash,structured_hash,fetched_at,http_status,available,extractor_version,structured_payload
  )
  select id,repeat('a',64),repeat('b',64),clock_timestamp(),200,true,'m3-acceptance',
         '{"status":"live","deadline":"2027-12-31"}'::jsonb
  from m3_ids where key='source_primary'
  returning id
)
insert into m3_ids select 'snapshot_initial',id from ins;

-- Source identity/classification is immutable.
do $$
begin
  begin
    update public.opportunity_sources set tier=2
    where id=(select id from m3_ids where key='source_primary');
    raise exception 'expected immutable source rejection';
  exception when others then
    if position('source identity/classification is immutable' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

select private.m3_transition_cycle('cycle:programme-one-2027','source_captured','editorial','reviewer-1','source captured');
select private.m3_transition_cycle('cycle:programme-one-2027','structured','editorial','reviewer-1','structured');
select private.m3_transition_cycle('cycle:programme-one-2027','editorial_review','editorial','reviewer-1','review');

-- Reviewed evidence requires reviewer identity.
do $$
begin
  begin
    perform private.m3_record_fact_evidence(
      'cycle:programme-one-2027','deadline',to_jsonb('2027-12-31'::text),
      (select id from m3_ids where key='source_primary'),
      (select id from m3_ids where key='snapshot_initial'),
      'supported','verified',null,'actor required',null
    );
    raise exception 'expected actor rejection';
  exception when others then
    if position('requires an editorial actor reference' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

insert into m3_ids
select v.key,
       private.m3_record_fact_evidence(
         'cycle:programme-one-2027',v.fact_key,v.fact_value,
         (select id from m3_ids where key='source_primary'),
         (select id from m3_ids where key='snapshot_initial'),
         'supported','verified','reviewer-1','initial evidence',null
       )
from (values
  ('e_status','status',to_jsonb('live'::text)),
  ('e_deadline_v1','deadline',to_jsonb('2027-12-31'::text)),
  ('e_funding','funding','{"type":"full"}'::jsonb),
  ('e_eligibility','eligibility','{"countries":["NG"]}'::jsonb),
  ('e_requirements','requirements','["passport"]'::jsonb),
  ('e_official_url','official_url',to_jsonb('https://example.org/programme-one'::text))
) as v(key,fact_key,fact_value);

select pg_temp.assert_true(
  (select fact_hash=private.m3_fact_hash(fact_value) and length(fact_hash)=64
   from public.opportunity_fact_evidence
   where id=(select id from m3_ids where key='e_deadline_v1')),
  'fact hash is server-computed SHA-256'
);

-- Caller cannot weaken minimum facts.
do $$
begin
  begin
    perform private.m3_verify_cycle(
      'cycle:programme-one-2027',array['deadline']::text[],'reviewer-1','underspecified'
    );
    raise exception 'expected incomplete-fact rejection';
  exception when others then
    if position('fact set is incomplete' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

select private.m3_verify_cycle(
  'cycle:programme-one-2027',
  array['status','deadline','funding','eligibility','requirements','official_url']::text[],
  'reviewer-1','initial strict verification'
);
select pg_temp.assert_true(
  (select strict_verified and editorial_state='verified' and evidence_density=1
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'strict verification succeeds with complete reviewed evidence'
);
select pg_temp.assert_true(
  (select verification_state='verified' and change_state='unchanged'
   from public.opportunity_cycles where id='cycle:programme-one-2027'),
  'M2 projection reflects strict verification'
);
select pg_temp.assert_true(
  (select jsonb_array_length(evidence_refs)=6
   from public.opportunity_editorial_events
   where cycle_id='cycle:programme-one-2027' and event_type='verification'
   order by created_at desc,id desc limit 1),
  'verification stores exact evidence ids'
);

-- An unused alternate source leaving active must not revoke verification.
with ins as (
  insert into public.opportunity_sources(
    provider_id,programme_id,cycle_id,url,normalized_url,source_type,tier,is_official
  ) values (
    'provider:provider-one','programme:provider-one:programme-one','cycle:programme-one-2027',
    'https://apply.example.org/programme-one','https://apply.example.org/programme-one',
    'official_application',1,true
  ) returning id
)
insert into m3_ids select 'source_alternate',id from ins;

with ins as (
  insert into public.opportunity_source_snapshots(
    source_id,content_hash,fetched_at,http_status,available,extractor_version,structured_payload
  )
  select id,repeat('c',64),clock_timestamp(),200,true,'m3-acceptance','{"deadline":"2027-12-31"}'::jsonb
  from m3_ids where key='source_alternate'
  returning id
)
insert into m3_ids select 'snapshot_alternate',id from ins;

select private.m3_record_fact_evidence(
  'cycle:programme-one-2027','deadline',to_jsonb('2027-12-31'::text),
  (select id from m3_ids where key='source_alternate'),
  (select id from m3_ids where key='snapshot_alternate'),
  'supported','verified','reviewer-2','alternate evidence',null
);
select private.m3_update_source_health(
  (select id from m3_ids where key='source_alternate'),'unavailable',clock_timestamp(),null
);
select pg_temp.assert_true(
  (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'unused alternate source health does not invalidate latest verification basis'
);

-- Material change is database-derived and fails closed.
with ins as (
  insert into public.opportunity_source_snapshots(
    source_id,content_hash,structured_hash,fetched_at,http_status,available,extractor_version,structured_payload
  )
  select id,repeat('d',64),repeat('e',64),clock_timestamp(),200,true,'m3-acceptance',
         '{"deadline":"2028-01-31"}'::jsonb
  from m3_ids where key='source_primary'
  returning id
)
insert into m3_ids select 'snapshot_changed',id from ins;

insert into m3_ids values (
  'change_deadline',
  private.m3_record_change(
    'cycle:programme-one-2027',
    (select id from m3_ids where key='source_primary'),
    (select id from m3_ids where key='snapshot_initial'),
    (select id from m3_ids where key='snapshot_changed'),
    'deadline',to_jsonb('2027-12-31'::text),to_jsonb('2028-01-31'::text),'deadline','minor'
  )
);
select pg_temp.assert_true(
  (select materiality='material' from public.opportunity_change_events
   where id=(select id from m3_ids where key='change_deadline')),
  'caller cannot downgrade consequential change materiality'
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='reverify_required'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'material change revokes strict verification'
);
select pg_temp.assert_true(
  (select verification_state='needs_review' and change_state='review_required'
   from public.opportunity_cycles where id='cycle:programme-one-2027'),
  'material change projects fail-closed into M2'
);

-- Pre-change evidence cannot clear re-verification.
do $$
begin
  begin
    perform private.m3_verify_cycle(
      'cycle:programme-one-2027',
      array['status','deadline','funding','eligibility','requirements','official_url']::text[],
      'reviewer-1','stale evidence'
    );
    raise exception 'expected stale evidence rejection';
  exception when others then
    if position('post-change reviewed official evidence snapshot' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

insert into m3_ids values (
  'e_deadline_v2',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','deadline',to_jsonb('2028-01-31'::text),
    (select id from m3_ids where key='source_primary'),
    (select id from m3_ids where key='snapshot_changed'),
    'supported','verified','reviewer-1','fresh post-change evidence',null
  )
);
select private.m3_verify_cycle(
  'cycle:programme-one-2027',
  array['status','deadline','funding','eligibility','requirements','official_url']::text[],
  'reviewer-1','reverified after change'
);
select pg_temp.assert_true(
  (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'fresh evidence restores strict verification'
);
select pg_temp.assert_true(
  exists(select 1 from public.opportunity_change_reviews
         where change_event_id=(select id from m3_ids where key='change_deadline') and review_state='resolved'),
  'reverification appends terminal change resolution'
);

-- Correction of exact verification-basis evidence invalidates immediately.
with ins as (
  insert into public.opportunity_source_snapshots(
    source_id,content_hash,fetched_at,http_status,available,extractor_version,structured_payload
  )
  select id,repeat('f',64),clock_timestamp(),200,true,'m3-acceptance','{"deadline":"2028-02-15"}'::jsonb
  from m3_ids where key='source_primary'
  returning id
)
insert into m3_ids select 'snapshot_corrected',id from ins;

insert into m3_ids values (
  'e_deadline_v3',
  private.m3_record_fact_evidence(
    'cycle:programme-one-2027','deadline',to_jsonb('2028-02-15'::text),
    (select id from m3_ids where key='source_primary'),
    (select id from m3_ids where key='snapshot_corrected'),
    'supported','verified','reviewer-1','basis correction',
    (select id from m3_ids where key='e_deadline_v2')
  )
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='reverify_required'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'correction of used evidence revokes strict verification'
);

select private.m3_verify_cycle(
  'cycle:programme-one-2027',
  array['status','deadline','funding','eligibility','requirements','official_url']::text[],
  'reviewer-1','verified after correction'
);

-- A source actually used by the latest basis leaving active fails closed.
select private.m3_update_source_health(
  (select id from m3_ids where key='source_primary'),'unavailable',clock_timestamp(),null
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='source_unavailable'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'used source health invalidates strict verification'
);
select pg_temp.assert_true(
  (select verification_state='source_unavailable'
   from public.opportunity_cycles where id='cycle:programme-one-2027'),
  'source unavailable state projects into M2'
);
select private.m3_update_source_health(
  (select id from m3_ids where key='source_primary'),'active',clock_timestamp(),clock_timestamp()
);
select pg_temp.assert_true(
  (select not strict_verified and editorial_state='source_unavailable'
   from public.opportunity_cycle_editorial_state where cycle_id='cycle:programme-one-2027'),
  'source recovery never auto-verifies'
);

-- History remains append-only.
do $$
begin
  begin
    update public.opportunity_source_snapshots set http_status=204
    where id=(select id from m3_ids where key='snapshot_initial');
    raise exception 'expected append-only rejection';
  exception when others then
    if position('M3 history is append-only' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

-- Cross-cycle provenance is rejected.
do $$
begin
  begin
    perform private.m3_record_fact_evidence(
      'cycle:programme-one-2028','deadline',to_jsonb('2028-12-31'::text),
      (select id from m3_ids where key='source_primary'),
      (select id from m3_ids where key='snapshot_corrected'),
      'supported','unreviewed',null,'cross-cycle',null
    );
    raise exception 'expected scope rejection';
  exception when others then
    if position('source does not apply to this cycle' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

-- Publication cannot bypass strict verification.
do $$
begin
  begin
    perform private.m3_transition_cycle(
      'cycle:programme-one-2028','published','editorial','reviewer-2','shortcut'
    );
    raise exception 'expected publication shortcut rejection';
  exception when others then
    if position('Publication transition requires prior strict verification' in sqlerrm)=0 then raise; end if;
  end;
end
$$;

select 'M3_DATABASE_ACCEPTANCE_PASS' as result;
