-- Preserve daily evidence and return incomplete work to the next scheduled worker.
create or replace function public.growth_recovery_prospect_evidence(p_run uuid, p_lane text, p_id text)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $fn$
 select jsonb_build_object('business_date',r.cursor->>'business_date','recorded_at',now(),
   'organisation_key',lower(btrim(p.organization)),'research_at',p.last_researched_at,'stage',p.stage)
 from growth_prospects p join growth_runs r on r.id=p_run
 where p.id::text=p_id and p_lane in ('commercial','ambassador')
  and p.growth_run_id=r.id and not p.suppressed
  and p.stage in ('ready_for_review','approved_to_contact','sent','engaged','replied','qualified','meeting_or_discussion','partner','won')
  and (p.last_researched_at at time zone 'Africa/Lagos')::date=(r.cursor->>'business_date')::date
  and p.draft_subject<>'' and length(p.draft_body)>100 and cardinality(p.source_urls)>0
  and p.contact_route like 'https://%' and p.contact_source like 'https://%' and length(p.evidence)>20 and length(p.why_fit)>20
  and ((p_lane='ambassador' and p.prospect_type='ambassador_prospect' and p.institution<>'' and p.role<>'')
    or (p_lane='commercial' and p.prospect_type<>'ambassador_prospect' and p.organization<>'' and p.sponsored_seat_angle<>''));
$fn$;

CREATE OR REPLACE FUNCTION public.growth_tracker_link_artifact(p_run uuid, p_lane text, p_type text, p_id text, p_region text DEFAULT NULL::text, p_status text DEFAULT 'created'::text, p_objective text DEFAULT NULL::text, p_predicted_signups numeric DEFAULT 0, p_predicted_plus numeric DEFAULT 0, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare x uuid; qualification jsonb; begin
 qualification:=public.growth_recovery_prospect_evidence(p_run,p_lane,p_id);
 insert into public.growth_run_artifacts(run_id,lane,artifact_type,artifact_id,region,status,objective,predicted_signups,predicted_plus,metadata) values(p_run,p_lane,p_type,p_id,p_region,p_status,p_objective,greatest(0,p_predicted_signups),greatest(0,p_predicted_plus),(coalesce(p_metadata,'{}'::jsonb)-'qualification_v1') ||
 case when qualification is null then '{}'::jsonb else jsonb_build_object('qualification_v1',qualification) end) on conflict(run_id,lane,artifact_type,artifact_id) do update set region=excluded.region,status=excluded.status,objective=excluded.objective,predicted_signups=excluded.predicted_signups,predicted_plus=excluded.predicted_plus,metadata=excluded.metadata || case when growth_run_artifacts.metadata ? 'qualification_v1'
 then jsonb_build_object('qualification_v1',growth_run_artifacts.metadata->'qualification_v1') else '{}'::jsonb end,updated_at=now() returning id into x; return x; end $function$;

CREATE OR REPLACE FUNCTION public.growth_recovery_ledger(p_run uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with run as (select *, (cursor->>'business_date')::date as business_day from growth_runs where id=p_run),
artifacts as (
 select a.*,r.business_day,coalesce(a.metadata#>>'{qualification_v1,organisation_key}',(select lower(btrim(p.organization)) from growth_prospects p where p.id::text=a.artifact_id)) organisation_key,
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
   when a.lane in('commercial','ambassador') then
     (a.metadata#>>'{qualification_v1,business_date}'=r.business_day::text
      or public.growth_recovery_prospect_evidence(r.id,a.lane,a.artifact_id) is not null)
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
$function$;

CREATE OR REPLACE FUNCTION public.growth_recovery_claim(p_day date, p_owner text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r growth_runs%rowtype; x jsonb; source_id uuid;
begin
 if p_day<>(now() at time zone 'Africa/Lagos')::date then raise exception 'growth:wrong_business_date'; end if;
 if p_owner is null or p_owner !~ '^[a-zA-Z0-9_.:-]{8,100}$' then raise exception 'growth:invalid_owner'; end if;
 perform pg_advisory_xact_lock(hashtextextended('growth-recovery:'||p_day::text,0));
 -- An expired lease is inactive. Keep past dates as accurate partial history.
 update growth_runs
 set status='paused',
     cursor=cursor||jsonb_build_object('business_state','incomplete','pause_reason',
       case when run_key='tracker:'||p_day::text then 'lease_expired' else 'business_day_closed' end),
     updated_at=now()
 where operator_label='chatgpt-growth-tracker' and run_key like 'tracker:%' and status='running'
   and coalesce((cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now();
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
end $function$;

CREATE OR REPLACE FUNCTION public.growth_recovery_execute(p_run uuid, p_owner text, p_operation text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r growth_runs%rowtype; err jsonb; result jsonb; op text; found_asset record; payload_hash text; safe_reason text; constraint_id text;
begin
 select * into r from growth_runs where id=p_run for update;
 if not found then raise exception 'growth:not_found'; end if;
 if r.status<>'running' or r.cursor#>>'{recovery,owner}' is distinct from p_owner or coalesce((r.cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now() then raise exception 'growth:lease_lost'; end if;
 if p_operation !~ '^[a-z0-9_:.\/-]{1,100}$' then raise exception 'growth:invalid_operation'; end if;
 payload_hash:=encode(extensions.digest(coalesce(p,'{}'::jsonb)::text,'sha256'),'hex');
 err:=r.cursor#>array['operation_errors',p_operation];
 if err->>'state'='blocked' and err->>'code'='invalid_data'
  and (err->>'payload_hash') is distinct from payload_hash then
  -- A changed input can fix validation. Retry the exact same invalid input only after changing it.
  update growth_runs set cursor=jsonb_set(cursor,'{operation_errors}',coalesce(cursor->'operation_errors','{}')-p_operation,true) where id=p_run;
  err:=null;
 end if;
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
   if op='commercial' and (select count(*) from growth_prospects where growth_run_id=p_run and prospect_type<>'ambassador_prospect' and stage in ('ready_for_review','approved_to_contact','sent','engaged','replied','qualified','meeting_or_discussion','partner','won'))>=5
    and not exists(select 1 from growth_prospects where growth_run_id=p_run and dedupe_key=p->>'dedupe_key') then
    return jsonb_build_object('executed',false,'reason','commercial_quota_complete');
   end if;
   result:=growth_tracker_upsert_prospect(p||jsonb_build_object('run_id',p_run));
  else raise exception 'growth:invalid_operation'; end if;
 exception when others then
  -- Do not persist raw provider messages or payloads, which may contain secrets.
  get stacked diagnostics constraint_id = CONSTRAINT_NAME;
  safe_reason:=case when sqlerrm ~ '^(growth|authority):[a-z_]{3,80}$' then sqlerrm end;
  result:=growth_recovery_failure(p_run,p_owner,p_operation,case when sqlstate like '22%' or sqlstate like '23%' or sqlstate='P0001' then 'invalid_data' when sqlstate='42501' then 'permission_denied' else 'unknown_operation_error' end,sqlstate like '08%' or sqlstate in('40001','40P01','57014'))
    || jsonb_strip_nulls(jsonb_build_object('sqlstate',sqlstate,'validation_reason',safe_reason,
       'constraint',case when constraint_id ~ '^[a-z_][a-z0-9_]{0,79}$' then constraint_id end,
       'payload_hash',payload_hash));
  update growth_runs set cursor=jsonb_set(cursor,array['operation_errors',p_operation],result) where id=p_run;
  return result||jsonb_build_object('executed',false);
 end;
 update growth_runs set cursor=jsonb_set(cursor,'{operation_errors}',coalesce(cursor->'operation_errors','{}')-p_operation,true),updated_at=now() where id=p_run;
 return jsonb_build_object('executed',true,'result',result);
end $function$;

create or replace function public.growth_recovery_finish_tick(p_run uuid, p_owner text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare
 run_row growth_runs%rowtype;
 next_stage text;
 remaining_stage text;
 ledger jsonb;
begin
 select * into run_row from growth_runs where id=p_run for update;
 if not found or run_row.status<>'running'
    or run_row.cursor#>>'{recovery,owner}' is distinct from p_owner
    or coalesce((run_row.cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now() then
   raise exception 'growth:lease_lost';
 end if;
 for next_stage in
   select item.value from jsonb_array_elements_text(run_row.plan) with ordinality item(value,position)
   where not item.value=any(run_row.steps_done) order by item.position
 loop
   begin
     perform growth_recovery_advance(p_run,p_owner,next_stage,jsonb_build_object('checked_by','finish_tick'));
   exception when raise_exception then
     if sqlerrm is distinct from 'growth:stage_evidence_missing:'||next_stage then raise; end if;
     remaining_stage:=next_stage;
     exit;
   end;
 end loop;
 if remaining_stage is null then
   return growth_tracker_complete_run(p_run);
 end if;
 ledger:=growth_recovery_ledger(p_run);
 update growth_runs set status='paused',updated_at=now(),
   cursor=cursor||jsonb_build_object('business_state','incomplete','awaiting_stage',remaining_stage,
     'last_tick_at',now(),'last_tick_ledger',ledger,
     'recovery',coalesce(cursor->'recovery','{}')||jsonb_build_object('lease_until',now()))
 where id=p_run;
 return ledger||jsonb_build_object('status','paused','awaiting_stage',remaining_stage);
end $fn$;

revoke all on function public.growth_recovery_prospect_evidence(uuid,text,text),public.growth_recovery_finish_tick(uuid,text) from public,anon,authenticated;
grant execute on function public.growth_recovery_prospect_evidence(uuid,text,text),public.growth_recovery_finish_tick(uuid,text) to service_role;

-- Capture only prospect links whose historical qualification can still be proven.
update public.growth_run_artifacts a
set metadata=metadata||jsonb_build_object('qualification_v1',public.growth_recovery_prospect_evidence(a.run_id,a.lane,a.artifact_id))
where a.lane in ('commercial','ambassador') and not a.metadata ? 'qualification_v1'
  and public.growth_recovery_prospect_evidence(a.run_id,a.lane,a.artifact_id) is not null;

-- Verify a published newsroom version via the existing pg_net transport.
-- Derive the HTTPS target exclusively from a stored slug, never a supplied URL.
create or replace function public.growth_recovery_check_seo(p_run uuid, p_owner text, p_asset uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare
 run_row growth_runs%rowtype;
 artifact growth_run_artifacts%rowtype;
 asset record;
 response net._http_response%rowtype;
 probe jsonb;
 request_id bigint;
 expected_url text;
 attempt integer;
 valid boolean;
 evidence jsonb;
 source_urls jsonb;
begin
 select * into run_row from growth_runs where id=p_run for update;
 if not found or run_row.status<>'running'
    or run_row.cursor#>>'{recovery,owner}' is distinct from p_owner
    or coalesce((run_row.cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now() then
   raise exception 'growth:lease_lost';
 end if;
 select * into artifact from growth_run_artifacts
 where run_id=p_run and lane='seo' and artifact_id=p_asset::text for update;
 if not found then raise exception 'growth:artifact_not_linked'; end if;
 select a.slug,v.id version_id,v.title into asset
 from growth_content_assets a join growth_content_versions v on v.asset_id=a.id and v.status='published'
 where a.id=p_asset and a.growth_run_id=p_run and a.status='active'
   and a.slug ~ '^[a-z0-9][a-z0-9-]{0,119}$'
   and exists(select 1 from growth_content_sources s where s.version_id=v.id and s.source_type='official_url' and s.ref like 'https://%')
 order by v.version desc limit 1;
 if not found then raise exception 'growth:no_published_version'; end if;
 expected_url:='https://providia.app/newsroom/'||asset.slug;
 if artifact.metadata->>'http_status'='200' and artifact.metadata->>'verified_version_id'=asset.version_id::text
    and artifact.metadata->>'public_url'=expected_url and artifact.metadata->>'verified_date'=run_row.cursor->>'business_date'
    and artifact.metadata->>'matches_source'='true' and artifact.metadata->>'body_sha256'~'^[0-9a-f]{64}$' then
   return jsonb_build_object('state','verified','public_url',expected_url,'replayed',true);
 end if;
 probe:=coalesce(artifact.metadata->'public_probe','{}'::jsonb);
 if probe->>'version_id' is distinct from asset.version_id::text then probe:='{}'::jsonb; end if;
 attempt:=coalesce((probe->>'attempt')::int,0);
 if probe->>'state'='queued' then
   select * into response from net._http_response where id=(probe->>'request_id')::bigint;
   if not found and (probe->>'requested_at')::timestamptz>now()-interval '2 minutes' then
     return jsonb_build_object('state','queued','public_url',expected_url,'attempt',attempt);
   end if;
   valid:=response.status_code=200 and not coalesce(response.timed_out,false)
     and (response.created at time zone 'Africa/Lagos')::date::text=run_row.cursor->>'business_date'
     and position(expected_url in coalesce(response.content,''))>0
     and position('/signup' in coalesce(response.content,''))>0
     and position(lower(substring(asset.title from '^[[:alnum:] ]{8,70}')) in lower(coalesce(response.content,'')))>0;
   select jsonb_agg(distinct s.ref) into source_urls
   from growth_content_sources s where s.version_id=asset.version_id and s.source_type='official_url'
     and s.ref like 'https://%' and position(s.ref in coalesce(response.content,''))>0;
   if valid and source_urls is not null then
     evidence:=jsonb_build_object('http_status',200,'verified_date',run_row.cursor->>'business_date',
       'public_url',expected_url,'public_checked_at',response.created,'verified_version_id',asset.version_id,
       'body_sha256',encode(extensions.digest(response.content,'sha256'),'hex'),'matches_source',true,'source_urls',source_urls,
       'verification_method','published version title, canonical URL, signup CTA and stored official-source link');
     update growth_run_artifacts set metadata=(metadata-'public_probe')||evidence,updated_at=now() where id=artifact.id;
     return evidence||jsonb_build_object('state','verified');
   end if;
   probe:=probe||jsonb_build_object('state','failed','status_code',response.status_code,'checked_at',now(),
     'reason',case when response.status_code=200 then 'public_content_mismatch' when response.status_code is null then 'no_http_response' else 'http_status_failure' end);
   update growth_run_artifacts set metadata=jsonb_set(metadata,'{public_probe}',probe,true),updated_at=now() where id=artifact.id;
   return probe||jsonb_build_object('public_url',expected_url);
 end if;
 if attempt>=3 then return probe||jsonb_build_object('state','terminal','public_url',expected_url); end if;
 if coalesce((probe->>'checked_at')::timestamptz,'epoch')>now()-interval '1 minute' then
   return probe||jsonb_build_object('state','retry_wait','public_url',expected_url);
 end if;
 request_id:=net.http_get(expected_url,headers:='{"User-Agent":"Providia-Growth-Verification/1.0","Cache-Control":"no-cache"}'::jsonb,timeout_milliseconds:=12000);
 probe:=jsonb_build_object('state','queued','request_id',request_id,'version_id',asset.version_id,'requested_at',now(),'attempt',attempt+1);
 update growth_run_artifacts set metadata=jsonb_set(metadata,'{public_probe}',probe,true),updated_at=now() where id=artifact.id;
 return probe||jsonb_build_object('public_url',expected_url);
end $fn$;
revoke all on function public.growth_recovery_check_seo(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.growth_recovery_check_seo(uuid,text,uuid) to service_role;

-- Reconcile existing expired rows without changing their evidence or completion dates.
update public.growth_runs set status='paused',updated_at=now(),
 cursor=cursor||jsonb_build_object('business_state','incomplete','pause_reason','lease_expired')
where operator_label='chatgpt-growth-tracker' and run_key like 'tracker:%' and status='running'
 and coalesce((cursor#>>'{recovery,lease_until}')::timestamptz,'epoch')<=now();
