-- Existing Growth Tracker is the operator for the sensing-only Growth Core.
-- No new tables, services, cron jobs, grants on user data, or paid resources.
-- HTTP evidence is an attestation by the trusted worker after an actual GET;
-- SQL deliberately does not pretend that a row proves a public page exists.
create or replace function public.growth_recovery_ledger(p_run uuid)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $fn$
with run as (select *, (cursor->>'business_date')::date as business_day from growth_runs where id=p_run),
artifacts as (
 select a.*,r.business_day,(select lower(btrim(p.organization)) from growth_prospects p where p.id::text=a.artifact_id) organisation_key,
  case
   when a.lane='scholarship' then exists (
    select 1 from opportunity_cycles c join opportunity_cycle_editorial_state e on e.cycle_id=c.id
    where c.id=a.artifact_id and c.status='live' and c.deadline>=r.business_day and (c.opens_on is null or c.opens_on<=r.business_day)
     and c.official_url like 'https://%' and e.strict_verified and e.editorial_state in('published','monitored')
     and (e.verified_at at time zone 'Africa/Lagos')::date=r.business_day
     and cardinality(e.verified_fact_keys)>=9
     and exists(select 1 from opportunity_editorial_events ev where ev.cycle_id=c.id and ev.event_type='publication' and (ev.created_at at time zone 'Africa/Lagos')::date=r.business_day))
   when a.lane='seo' then exists (
    select 1 from growth_content_assets ca join growth_content_versions v on v.asset_id=ca.id and v.status='published'
    where ca.id::text=a.artifact_id and ca.status='active' and ca.region=a.region and ca.region in('africa','europe','americas')
     and (ca.published_at at time zone 'Africa/Lagos')::date=r.business_day and ca.primary_keyword<>'' and ca.search_intent<>''
     and ca.meta_title<>'' and ca.meta_description<>'' and jsonb_array_length(v.blocks)>0
     and exists(select 1 from growth_content_sources s where s.version_id=v.id and s.source_type='official_url' and s.ref like 'https://%'))
   when a.lane in('commercial','ambassador') then exists (
    select 1 from growth_prospects p where p.id::text=a.artifact_id and p.stage='ready_for_review' and not p.suppressed
     and (p.last_researched_at at time zone 'Africa/Lagos')::date=r.business_day and p.growth_run_id=r.id
     and p.draft_subject<>'' and length(p.draft_body)>100 and cardinality(p.source_urls)>0
     and p.contact_route like 'https://%' and p.contact_source like 'https://%' and length(p.evidence)>20 and length(p.why_fit)>20
     and ((a.lane='ambassador' and p.prospect_type='ambassador_prospect' and p.institution<>'' and p.role<>'')
      or (a.lane='commercial' and p.prospect_type<>'ambassador_prospect' and p.organization<>'' and p.sponsored_seat_angle<>'')))
   when a.lane='optimizer' and a.artifact_type='experiment' then exists (
    select 1 from growth_experiment_ledger e where e.id::text=a.artifact_id and e.growth_run_id=r.id
     and e.status in('running','completed') and (e.started_at at time zone 'Africa/Lagos')::date=r.business_day
     and e.primary_metric<>'' and e.hypothesis<>'' and jsonb_typeof(e.result->'baseline')='object'
     and e.result->>'measurement_query'<>'' and e.result->>'next_measurement_at'<>''
     and e.result->>'execution_verified'='true' and e.result->>'public_url' like 'https://providia.app/%')
   else false end db_ok
 from growth_run_artifacts a join run r on r.id=a.run_id
), checked as (
 select *, (db_ok and metadata->>'http_status'='200' and metadata->>'verified_date'=business_day::text
  and metadata->>'body_sha256' ~ '^[0-9a-f]{64}$' and metadata->>'matches_source'='true'
  and metadata->>'public_url' like 'https://providia.app/%'
  and (lane<>'seo' or exists(select 1 from growth_content_versions v where v.asset_id::text=artifact_id and v.status='published' and v.id::text=metadata->>'verified_version_id')))
  public_ok from artifacts
), lanes(lane,required) as (values('scholarship',1),('seo',3),('commercial',5),('ambassador',1),('optimizer',1)),
counts as (
 select l.lane,l.required,count(distinct c.artifact_id) filter(where c.db_ok) db_count,
 count(distinct c.artifact_id) filter(where c.db_ok and (l.lane in('commercial','ambassador') or c.public_ok)) verified_count,
 count(distinct c.region) filter(where c.public_ok and c.region in('africa','europe','americas')) regions,
 count(distinct c.organisation_key) filter(where c.db_ok) organisations,
 coalesce(jsonb_agg(jsonb_build_object('id',c.artifact_id,'region',c.region,'state',case when c.public_ok then 'VERIFIED PUBLIC' when c.db_ok then 'VERIFIED DATABASE-ONLY' else 'BLOCKED' end,'sources',c.metadata->'source_urls','public_url',c.metadata->>'public_url','checked_at',c.metadata->>'public_checked_at','error',c.metadata->>'error')) filter(where c.id is not null),'[]'::jsonb) evidence
 from lanes l left join checked c on c.lane=l.lane group by l.lane,l.required
), results as (
 select *, (case when lane='commercial' then verified_count=5 and organisations=5 when lane='seo' then verified_count>=3 and regions=3 else verified_count>=required end) done from counts
)
select jsonb_build_object('run_id',p_run,'business_date',(select business_day from run),'all_verified',bool_and(done),
 'all_database_ready',bool_and(case when lane='commercial' then db_count=5 else db_count>=required end),
 'objectives',jsonb_agg(jsonb_build_object('lane',lane,'required_count',required,'database_count',db_count,'verified_count',verified_count,'state',case when done and lane in('commercial','ambassador') then 'VERIFIED DATABASE-ONLY' when done then 'VERIFIED PUBLIC' when db_count>0 then 'PARTIALLY COMPLETED' else 'PENDING' end,'complete',done,'evidence',evidence,'next_safe_action',case when done then 'Reuse verified outputs; do not duplicate' when lane in('commercial','ambassador') then 'Research and save missing unsent dossiers; never contact without approval' else 'Execute missing work and independently GET the resulting public URL' end) order by lane)) from results;
$fn$;

create or replace function public.growth_recovery_claim(p_day date,p_owner text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare r growth_runs%rowtype; x jsonb; source_id uuid;
begin
 if p_day<>(now() at time zone 'Africa/Lagos')::date then raise exception 'growth:wrong_business_date'; end if;
 if p_owner is null or p_owner !~ '^[a-zA-Z0-9_.:-]{8,100}$' then raise exception 'growth:invalid_owner'; end if;
 perform pg_advisory_xact_lock(hashtextextended('growth-recovery:'||p_day::text,0));
 insert into growth_runs(run_key,kind,plan,operator_label,cursor)
 values('tracker:'||p_day::text,'daily','["sense","score","decide","create","distribute","learn","verify"]','chatgpt-growth-tracker',jsonb_build_object('business_date',p_day))
 on conflict(run_key) do nothing;
 select * into r from growth_runs where run_key='tracker:'||p_day::text for update;
 if r.status='completed' then return jsonb_build_object('claimed',false,'reason','already_verified','run_id',r.id,'ledger',growth_recovery_ledger(r.id)); end if;
 x:=coalesce(r.cursor->'recovery','{}');
 if x->>'owner' is distinct from p_owner and coalesce((x->>'lease_until')::timestamptz,'epoch')>now() then
  return jsonb_build_object('claimed',false,'reason','worker_active','run_id',r.id,'lease_until',x->>'lease_until');
 end if;
 select id into source_id from growth_runs where run_key='daily.'||(p_day-1)::text and 'sense'=any(steps_done);
 -- Sensing routes have maxDuration=300 and do not start a background operator.
 -- Preserve historical sensing checkpoints; stop presenting them as live workers.
 update growth_runs set status='paused',error='OPERATOR_HANDOFF: sensing-only cron finished; recovery owns unfinished business stages',
  cursor=cursor||jsonb_build_object('handoff_run_id',r.id,'business_state','blocked'),updated_at=now()
 where kind='daily' and operator_label='cron' and status='running' and updated_at<now()-interval '10 minutes';
 update growth_runs set status='running',plan='["sense","score","decide","create","distribute","learn","verify"]',
  cursor=cursor||jsonb_build_object('business_date',p_day,'sense_run_id',source_id,'business_state','running','recovery',x||jsonb_build_object('owner',p_owner,'lease_until',now()+interval '10 minutes','heartbeat_at',now())),updated_at=now()
 where id=r.id returning * into r;
 return jsonb_build_object('claimed',true,'run_id',r.id,'cursor',r.cursor,'steps_done',r.steps_done,'ledger',growth_recovery_ledger(r.id));
end $fn$;

-- Fenced executor for the two existing publication/CRM ingestion contracts.
-- Independent operations continue after a failure; retries never replay other lanes.
create or replace function public.growth_recovery_execute(p_run uuid,p_owner text,p_operation text,p jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare r growth_runs%rowtype; err jsonb; result jsonb; op text; found_asset record;
begin
 select * into r from growth_runs where id=p_run for update;
 if not found then raise exception 'growth:not_found'; end if;
 if r.status<>'running' or r.cursor#>>'{recovery,owner}' is distinct from p_owner or coalesce((r.cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now() then raise exception 'growth:lease_lost'; end if;
 if p_operation !~ '^[a-z0-9_:.\/-]{1,100}$' then raise exception 'growth:invalid_operation'; end if;
 err:=r.cursor#>array['operation_errors',p_operation];
 if err->>'state' in('blocked','failed') then return jsonb_build_object('executed',false,'reason','terminal_operation','error',err); end if;
 if coalesce((err->>'retry_after')::timestamptz,'epoch')>now() then return jsonb_build_object('executed',false,'reason','retry_not_due','error',err); end if;
 begin
  op:=split_part(p_operation,':',1);
  if op='seo' then
   if p_operation<>'seo:'||(p->>'region') then raise exception 'growth:invalid_operation'; end if;
   select ca.id, v.id version_id,v.version into found_asset from growth_content_assets ca join growth_content_versions v on v.asset_id=ca.id and v.status='published'
    where ca.slug=p->>'slug' and ca.growth_run_id=p_run and ca.region=p->>'region'
    and v.content_hash=encode(extensions.digest(coalesce(p->>'body','')||'|'||coalesce(p->>'title','')||'|'||coalesce((p->'blocks')::text,''),'sha256'),'hex') order by v.version desc limit 1;
   if found then return jsonb_build_object('executed',true,'replayed',true,'result',jsonb_build_object('assetId',found_asset.id,'versionId',found_asset.version_id,'version',found_asset.version)); end if;
   result:=growth_tracker_publish_seo(p||jsonb_build_object('run_id',p_run));
  elsif op in('commercial','ambassador') then
   if (op='ambassador') is distinct from (p->>'prospect_type'='ambassador_prospect') then raise exception 'growth:invalid_operation'; end if;
   if exists(select 1 from growth_prospects where dedupe_key=p->>'dedupe_key' and stage not in('discovered','researching','ready_for_review')) then
    return jsonb_build_object('executed',false,'reason','existing_prospect_in_pipeline','next_safe_action','Preserve approval/contact history; choose a different qualified prospect');
   end if;
   if op='commercial' and (select count(*) from growth_prospects where growth_run_id=p_run and prospect_type<>'ambassador_prospect' and stage='ready_for_review')>=5
    and not exists(select 1 from growth_prospects where growth_run_id=p_run and dedupe_key=p->>'dedupe_key') then
    return jsonb_build_object('executed',false,'reason','commercial_quota_complete');
   end if;
   result:=growth_tracker_upsert_prospect(p||jsonb_build_object('run_id',p_run));
  else raise exception 'growth:invalid_operation'; end if;
 exception when others then
  -- Do not persist raw provider messages or payloads, which may contain secrets.
  return growth_recovery_failure(p_run,p_owner,p_operation,case when sqlstate like '22%' or sqlstate like '23%' or sqlstate='P0001' then 'invalid_data' when sqlstate='42501' then 'permission_denied' else 'unknown_operation_error' end,sqlstate like '08%' or sqlstate in('40001','40P01','57014'))||jsonb_build_object('executed',false);
 end;
 update growth_runs set cursor=jsonb_set(cursor,'{operation_errors}',coalesce(cursor->'operation_errors','{}')-p_operation,true),updated_at=now() where id=p_run;
 return jsonb_build_object('executed',true,'result',result);
end $fn$;

-- A working measurement query, not a stored promise to measure later.
create or replace function public.growth_recovery_measure(p_run uuid)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $fn$
with exp as (select * from growth_experiment_ledger where growth_run_id=p_run and status in('running','completed')),
guides as (select jsonb_array_elements_text(audience->'paths') path from exp where jsonb_typeof(audience->'paths')='array'),
exposure as (select session_id,min(at) first_at from analytics_events where kind='view' and session_id is not null and path in(select path from guides) and at>=(select min(started_at) from exp) group by session_id),
entries as (select distinct e.session_id from exposure e join analytics_events a on a.session_id=e.session_id and a.at>=e.first_at where a.kind='view' and a.path in('/signup','/signup/email'))
select jsonb_build_object('measured_at',now(),'guide_sessions',(select count(*) from exposure),'signup_entry_sessions',(select count(*) from entries),'signup_entry_rate',(select count(*)::numeric from entries)/nullif((select count(*) from exposure),0),'definition','Distinct same-session signup entries after a guide view / distinct exposed sessions; no causal uplift claim')
$fn$;

revoke all on function public.growth_recovery_execute(uuid,text,text,jsonb),public.growth_recovery_measure(uuid) from public,anon,authenticated;
grant execute on function public.growth_recovery_execute(uuid,text,text,jsonb),public.growth_recovery_measure(uuid) to service_role;

create or replace function public.growth_recovery_advance(p_run uuid,p_owner text,p_step text,p_evidence jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare r growth_runs%rowtype; nxt text; l jsonb; allowed boolean:=false; bd date;
begin
 select * into r from growth_runs where id=p_run for update;
 if not found then raise exception 'growth:not_found'; end if;
 if r.cursor#>>'{recovery,owner}' is distinct from p_owner or coalesce((r.cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now() then raise exception 'growth:lease_lost'; end if;
 if p_step=any(r.steps_done) then return jsonb_build_object('replayed',true,'step',p_step); end if;
 select value into nxt from jsonb_array_elements_text(r.plan) with ordinality t(value,n) where not value=any(r.steps_done) order by n limit 1;
 if p_step is distinct from nxt then raise exception 'growth:out_of_order'; end if;
 bd:=(r.cursor->>'business_date')::date;
 l:=growth_recovery_ledger(p_run);
 case p_step
  when 'sense' then allowed:=exists(select 1 from growth_runs s where s.id::text=r.cursor->>'sense_run_id' and 'sense'=any(s.steps_done) and s.cursor->>'senseDate'=(bd-1)::text);
  when 'score' then allowed:=not exists(select 1 from growth_demand_objects where status='active' and ((scored_at at time zone 'Africa/Lagos')::date is distinct from bd or priority_score is null));
  when 'decide' then allowed:=exists(select 1 from growth_decisions where run_id=p_run and length(rationale)>30);
  when 'create' then allowed:=(l->>'all_database_ready')::boolean;
  when 'distribute' then allowed:=(l->>'all_verified')::boolean;
  when 'learn' then allowed:=exists(select 1 from growth_experiment_ledger where growth_run_id=p_run and result->>'measurement_query'<>'' and result->>'next_measurement_at'<>'');
  when 'verify' then allowed:=(l->>'all_verified')::boolean;
  else raise exception 'growth:invalid_stage';
 end case;
 if not coalesce(allowed,false) then raise exception 'growth:stage_evidence_missing:%',p_step; end if;
 update growth_runs set steps_done=array_append(steps_done,p_step),cursor=jsonb_set(cursor,array['stage_evidence',p_step],coalesce(p_evidence,'{}')||jsonb_build_object('verified_at',now()),true),updated_at=now() where id=p_run;
 -- jsonb_set does not create missing intermediate objects.
 update growth_runs set cursor=cursor||jsonb_build_object('stage_evidence',coalesce(cursor->'stage_evidence','{}')||jsonb_build_object(p_step,coalesce(p_evidence,'{}')||jsonb_build_object('verified_at',now())),'business_state',case when p_step='verify' then 'completed' else 'partially_completed' end),updated_at=now() where id=p_run;
 return jsonb_build_object('step',p_step,'verified',true,'ledger',l);
end $fn$;

create or replace function public.growth_recovery_failure(p_run uuid,p_owner text,p_operation text,p_code text,p_retryable boolean)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare r growth_runs%rowtype; n int; x jsonb; st text;
begin
 if p_operation !~ '^[a-z0-9_:.\/-]{1,100}$' or p_code not in('source_unavailable','invalid_data','permission_denied','public_verification_failed','provider_timeout','unknown_operation_error') then raise exception 'growth:unsafe_error_detail'; end if;
 select * into r from growth_runs where id=p_run for update;
 if not found then raise exception 'growth:not_found'; end if;
 if r.cursor#>>'{recovery,owner}' is distinct from p_owner or coalesce((r.cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now() then raise exception 'growth:lease_lost'; end if;
 n:=coalesce((r.cursor#>>array['operation_errors',p_operation,'attempts'])::int,0)+1;
 st:=case when not p_retryable then 'blocked' when n>=3 then 'failed' else 'retryable_failure' end;
 x:=jsonb_build_object('operation',p_operation,'code',p_code,'attempts',n,'state',st,'recorded_at',now(),'retry_after',case when st='retryable_failure' then now()+make_interval(secs=>case when n=1 then 60 else 300 end) else null end,'next_safe_action',case when st in('blocked','failed') then 'Intervention required; continue independent objectives' else 'Retry only this operation after retry_after; reuse outputs' end);
 update growth_runs set cursor=cursor||jsonb_build_object('operation_errors',coalesce(cursor->'operation_errors','{}')||jsonb_build_object(p_operation,x),'business_state','partially_completed'),error=p_operation||':'||p_code,updated_at=now() where id=p_run;
 return x;
end $fn$;

create or replace function public.growth_tracker_complete_run(p_run uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare r growth_runs%rowtype; l jsonb;
begin
 select * into r from growth_runs where id=p_run for update;
 if not found then raise exception 'growth:not_found'; end if;
 l:=growth_recovery_ledger(p_run);
 if not coalesce((l->>'all_verified')::boolean,false) or not 'verify'=any(r.steps_done) then raise exception 'growth:incomplete_daily_run'; end if;
 update growth_runs set status='completed',completed_at=coalesce(completed_at,now()),error=null,updated_at=now(),cursor=cursor||jsonb_build_object('business_state','completed','completion_ledger',l,'recovery',coalesce(cursor->'recovery','{}')||jsonb_build_object('lease_until',now())) where id=p_run;
 return l||jsonb_build_object('status','completed');
end $fn$;

revoke all on function public.growth_recovery_ledger(uuid),public.growth_recovery_claim(date,text),public.growth_recovery_advance(uuid,text,text,jsonb),public.growth_recovery_failure(uuid,text,text,text,boolean),public.growth_tracker_complete_run(uuid) from public,anon,authenticated;
grant execute on function public.growth_recovery_ledger(uuid),public.growth_recovery_claim(date,text),public.growth_recovery_advance(uuid,text,text,jsonb),public.growth_recovery_failure(uuid,text,text,text,boolean),public.growth_tracker_complete_run(uuid) to service_role;

-- The Plus target is paid subscriptions, not trial/admin entitlements.
-- Retain configured historical baseline in evidence; reconstruct the paid baseline
-- from payment term dates instead of rewriting subscription or goal records.
create or replace function public.growth_tracker_snapshot(p_run uuid default null)
returns jsonb language plpgsql security definer set search_path=public,auth,pg_temp as $fn$
declare g growth_goals%rowtype; r growth_daily_metrics%rowtype; bd date:=(now() at time zone 'Africa/Lagos')::date;
 total_u int; total_p int; baseline_paid int; day_no int; new_u int; new_p int; req_u numeric; req_p numeric; proof jsonb;
begin
 select * into g from growth_goals where status='active' order by created_at desc limit 1;
 if not found then raise exception 'growth:no_active_goal'; end if;
 select count(*)::int into total_u from auth.users;
 select count(distinct user_id)::int into total_p from payments where provider='paystack' and status='success' and paid_at is not null and applied_at is not null and refunded_at is null and starts_at<=now() and ends_at>now();
 select count(distinct user_id)::int into baseline_paid from payments where provider='paystack' and status='success' and paid_at is not null and applied_at is not null and paid_at<(g.starts_on::timestamp at time zone 'Africa/Lagos') and starts_at<=(g.starts_on::timestamp at time zone 'Africa/Lagos') and ends_at>(g.starts_on::timestamp at time zone 'Africa/Lagos') and (refunded_at is null or refunded_at>(g.starts_on::timestamp at time zone 'Africa/Lagos'));
 proof:=jsonb_build_object('plus_metric','Active paid Paystack terms: success, paid, applied, not refunded, start<=now<end','configured_access_baseline_plus',g.baseline_plus,'verified_paid_baseline_plus',baseline_paid,
  'plus_access_profiles',(select count(*) from profiles where plan='plus' and (plus_until is null or plus_until>now())),
  'trial_access_profiles',(select count(*) from profiles where plan='plus' and plus_source='trial' and (plus_until is null or plus_until>now())),
  'granted_access_profiles',(select count(*) from profiles where plan='plus' and plus_source='admin' and (plus_until is null or plus_until>now())),
  'verified_payment_count',(select count(*) from payments where provider='paystack' and status='success' and paid_at is not null and applied_at is not null and refunded_at is null),
  'revenue_by_currency',(select coalesce(jsonb_agg(t),'[]') from(select currency,sum(coalesce(amount_minor,amount_kobo)) revenue_minor from payments where provider='paystack' and status='success' and paid_at is not null and applied_at is not null and refunded_at is null group by currency)t));
 day_no:=greatest(1,least((bd-g.starts_on)+1,(g.ends_on-g.starts_on)+1));
 new_u:=greatest(0,total_u-g.baseline_signups);new_p:=greatest(0,total_p-baseline_paid);
 req_u:=g.target_signups::numeric*day_no/((g.ends_on-g.starts_on)+1);req_p:=g.target_plus::numeric*day_no/((g.ends_on-g.starts_on)+1);
 insert into growth_daily_metrics(run_id,goal_id,snapshot_date,total_signups,total_plus,new_signups_since_start,new_plus_since_start,required_signups_to_date,required_plus_to_date,signup_pace_ratio,plus_pace_ratio,signup_to_plus_ratio,evidence)
 values(p_run,g.id,bd,total_u,total_p,new_u,new_p,req_u,req_p,new_u/nullif(req_u,0),new_p/nullif(req_p,0),new_p::numeric/nullif(new_u,0),proof)
 on conflict(goal_id,snapshot_date) do update set run_id=coalesce(excluded.run_id,growth_daily_metrics.run_id),total_signups=excluded.total_signups,total_plus=excluded.total_plus,new_signups_since_start=excluded.new_signups_since_start,new_plus_since_start=excluded.new_plus_since_start,required_signups_to_date=excluded.required_signups_to_date,required_plus_to_date=excluded.required_plus_to_date,signup_pace_ratio=excluded.signup_pace_ratio,plus_pace_ratio=excluded.plus_pace_ratio,signup_to_plus_ratio=excluded.signup_to_plus_ratio,evidence=growth_daily_metrics.evidence||excluded.evidence returning * into r;
 return jsonb_build_object('goal',jsonb_build_object('id',g.id,'startsOn',g.starts_on,'endsOn',g.ends_on,'targetSignups',g.target_signups,'targetPlus',g.target_plus,'baselineSignups',g.baseline_signups,'baselinePlus',baseline_paid),'snapshot',to_jsonb(r),'requiredPerDay',jsonb_build_object('signups',round(g.target_signups::numeric/((g.ends_on-g.starts_on)+1),2),'plus',round(g.target_plus::numeric/((g.ends_on-g.starts_on)+1),2)));
end $fn$;
revoke all on function public.growth_tracker_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.growth_tracker_snapshot(uuid) to service_role;
