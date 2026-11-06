-- Stage monotonicity fix for Providia Growth Recovery.
-- A qualified dossier must remain counted after approval/sending/engagement.
-- This does NOT assert provider delivery or waive any dossier quality/freshness checks.
-- A paused, lost or suppressed prospect is excluded from daily qualified totals.
-- Mirrors the current production function definitions, changing only valid forward stages.

CREATE OR REPLACE FUNCTION public.growth_recovery_execute(p_run uuid, p_owner text, p_operation text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
   if op='commercial' and (select count(*) from growth_prospects where growth_run_id=p_run and prospect_type<>'ambassador_prospect' and stage in ('ready_for_review','approved_to_contact','sent','engaged','replied','qualified','meeting_or_discussion','partner','won'))>=5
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
end $function$;

CREATE OR REPLACE FUNCTION public.growth_recovery_ledger(p_run uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    select 1 from growth_prospects p where p.id::text=a.artifact_id and p.stage in ('ready_for_review','approved_to_contact','sent','engaged','replied','qualified','meeting_or_discussion','partner','won') and not p.suppressed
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
$function$;
