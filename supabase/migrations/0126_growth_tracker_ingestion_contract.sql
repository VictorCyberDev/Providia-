-- Safe ingestion contract for the ChatGPT Growth Tracker.
-- Keeps publication provenance and human approval boundaries intact.

create or replace function public.growth_tracker_publish_seo(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_run uuid := nullif(p->>'run_id','')::uuid;
  v_region text := lower(coalesce(p->>'region',''));
  v_slug text := p->>'slug';
  v_payload jsonb;
  v_result jsonb;
  v_asset uuid;
  v_hash text;
begin
  if v_run is null or not exists(select 1 from public.growth_runs where id=v_run and status='running') then raise exception 'growth:invalid_run'; end if;
  if v_region not in ('africa','europe','americas') then raise exception 'growth:invalid_region'; end if;
  if coalesce(p->>'primary_keyword','')='' or coalesce(p->>'search_intent','')='' then raise exception 'growth:missing_seo_strategy'; end if;
  if jsonb_typeof(p->'sources') is distinct from 'array' or jsonb_array_length(p->'sources')=0 then raise exception 'growth:missing_sources'; end if;
  if jsonb_typeof(p->'fact_refs') is distinct from 'array' or jsonb_array_length(p->'fact_refs')=0 then raise exception 'growth:missing_fact_refs'; end if;
  if jsonb_typeof(p->'claims') is distinct from 'array' then raise exception 'growth:missing_claims'; end if;
  if jsonb_typeof(p->'blocks') is distinct from 'array' or jsonb_array_length(p->'blocks')=0 then raise exception 'growth:missing_blocks'; end if;
  v_hash := encode(digest(coalesce(p->>'body','') || '|' || coalesce(p->>'title','') || '|' || coalesce((p->'blocks')::text,''),'sha256'),'hex');
  v_payload := jsonb_build_object(
    'slug',v_slug,'kind','newsroom_item','title',p->>'title','summary',p->>'summary','body',p->>'body','blocks',p->'blocks','claims',p->'claims','fact_refs',p->'fact_refs','sources',p->'sources','links',coalesce(p->'links','[]'::jsonb),'content_hash',v_hash,'publish',true,'audience','public','compiler','chatgpt-growth-tracker','franchise','growth_search','edition_date',current_date::text,
    'entity_key',coalesce(p->>'entity_key','growth-seo:'||v_slug),'topic_key',coalesce(p->>'topic_key','growth-seo.'||v_region)
  );
  v_result := public.authority_persist_asset(v_payload);
  v_asset := (v_result->>'assetId')::uuid;
  update public.growth_content_assets set growth_run_id=v_run,region=v_region,primary_keyword=p->>'primary_keyword',search_intent=p->>'search_intent',related_opportunity_slug=nullif(p->>'related_opportunity_slug',''),conversion_goal=coalesce(nullif(p->>'conversion_goal',''),'signup'),cta_config=coalesce(p->'cta_config',jsonb_build_object('primary','Create your free Providia account','secondary','Track this opportunity')),meta_title=left(coalesce(nullif(p->>'meta_title',''),p->>'title'),70),meta_description=left(coalesce(nullif(p->>'meta_description',''),p->>'summary'),160),published_at=now() where id=v_asset;
  perform public.growth_tracker_link_artifact(v_run,'seo','content_asset',v_asset::text,v_region,'published',coalesce(p->>'objective','organic search to signup'),coalesce((p->>'predicted_signups')::numeric,0),coalesce((p->>'predicted_plus')::numeric,0),jsonb_build_object('slug',v_slug,'keyword',p->>'primary_keyword','intent',p->>'search_intent'));
  return v_result || jsonb_build_object('region',v_region,'publicPath','/newsroom/'||v_slug);
end $$;

create or replace function public.growth_tracker_upsert_prospect(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_run uuid := nullif(p->>'run_id','')::uuid;
  v_type text := p->>'prospect_type';
  v_id uuid;
  v_dedupe text;
  v_lane text;
  v_sources text[];
begin
  if v_run is null or not exists(select 1 from public.growth_runs where id=v_run and status='running') then raise exception 'growth:invalid_run'; end if;
  if v_type not in ('university','campus_organization','student_organization','faculty','admissions','careers_office','international_office','financial_aid_office','ngo','foundation','scholarship_provider','creator','company','institutional_buyer','community','ambassador_prospect') then raise exception 'growth:invalid_prospect_type'; end if;
  select coalesce(array_agg(value),array[]::text[]) into v_sources from jsonb_array_elements_text(coalesce(p->'source_urls','[]'::jsonb));
  if cardinality(v_sources)=0 or exists(select 1 from unnest(v_sources) u where u !~ '^https://') then raise exception 'growth:invalid_sources'; end if;
  if length(btrim(coalesce(p->>'evidence','')))<12 or length(btrim(coalesce(p->>'why_fit','')))<12 then raise exception 'growth:insufficient_evidence'; end if;
  if coalesce((p->>'confidence')::numeric,0)<0.50 or coalesce((p->>'confidence')::numeric,0)>1 then raise exception 'growth:bad_confidence'; end if;
  if coalesce(p->>'draft_subject','')='' or coalesce(p->>'draft_body','')='' then raise exception 'growth:missing_draft'; end if;
  v_dedupe := coalesce(nullif(p->>'dedupe_key',''),encode(digest(lower(coalesce(p->>'organization','')||'|'||coalesce(p->>'name','')||'|'||v_type),'sha256'),'hex'));
  insert into public.growth_prospects(prospect_type,name,organization,country,institution,role,source_urls,audience,evidence,confidence,why_fit,proposed_offer,acquisition_potential,commercial_potential,missing_research,next_action,contact_route,contact_source,contact_public,stage,draft_subject,draft_body,mission,growth_run_id,dedupe_key,last_researched_at,objective,predicted_signups,predicted_plus,sponsored_seat_angle,estimated_value_minor,follow_up_angle)
  values(v_type,p->>'name',nullif(p->>'organization',''),nullif(p->>'country',''),nullif(p->>'institution',''),nullif(p->>'role',''),v_sources,nullif(p->>'audience',''),p->>'evidence',(p->>'confidence')::numeric,p->>'why_fit',nullif(p->>'proposed_offer',''),nullif(p->>'acquisition_potential',''),nullif(p->>'commercial_potential',''),nullif(p->>'missing_research',''),nullif(p->>'next_action',''),nullif(p->>'contact_route',''),nullif(p->>'contact_source',''),nullif(p->>'contact_public',''),'ready_for_review',p->>'draft_subject',p->>'draft_body',case when v_type='ambassador_prospect' then 'chatgpt_ambassador' else 'chatgpt_commercial' end,v_run,v_dedupe,now(),coalesce(p->>'objective',case when v_type='ambassador_prospect' then 'ambassador acquisition' else 'partnership / sponsored seats' end),coalesce((p->>'predicted_signups')::numeric,0),coalesce((p->>'predicted_plus')::numeric,0),nullif(p->>'sponsored_seat_angle',''),nullif(p->>'estimated_value_minor','')::bigint,nullif(p->>'follow_up_angle',''))
  on conflict(dedupe_key) do update set source_urls=excluded.source_urls,evidence=excluded.evidence,confidence=excluded.confidence,why_fit=excluded.why_fit,proposed_offer=excluded.proposed_offer,acquisition_potential=excluded.acquisition_potential,commercial_potential=excluded.commercial_potential,missing_research=excluded.missing_research,next_action=excluded.next_action,contact_route=excluded.contact_route,contact_source=excluded.contact_source,contact_public=excluded.contact_public,draft_subject=excluded.draft_subject,draft_body=excluded.draft_body,growth_run_id=excluded.growth_run_id,last_researched_at=now(),objective=excluded.objective,predicted_signups=excluded.predicted_signups,predicted_plus=excluded.predicted_plus,sponsored_seat_angle=excluded.sponsored_seat_angle,estimated_value_minor=excluded.estimated_value_minor,follow_up_angle=excluded.follow_up_angle,updated_at=now()
  returning id into v_id;
  insert into public.growth_prospect_events(prospect_id,actor,kind,body,detail) values(v_id,'chatgpt-growth-tracker','research','Grounded prospect prepared for owner review.',jsonb_build_object('run_id',v_run,'sources',v_sources,'confidence',(p->>'confidence')::numeric)) on conflict do nothing;
  v_lane := case when v_type='ambassador_prospect' then 'ambassador' else 'commercial' end;
  perform public.growth_tracker_link_artifact(v_run,v_lane,case when v_type='ambassador_prospect' then 'ambassador_prospect' else 'prospect' end,v_id::text,nullif(p->>'region',''),'ready_for_review',coalesce(p->>'objective','review and contact'),coalesce((p->>'predicted_signups')::numeric,0),coalesce((p->>'predicted_plus')::numeric,0),jsonb_build_object('name',p->>'name','organization',p->>'organization','contact',p->>'contact_public'));
  return jsonb_build_object('id',v_id,'stage','ready_for_review','adminPath','/admin/growth/prospects/'||v_id,'lane',v_lane);
end $$;

create or replace function public.growth_tracker_record_intervention(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare v_run uuid:=nullif(p->>'run_id','')::uuid; v_id uuid; v_snap jsonb;
begin
  if v_run is null or not exists(select 1 from public.growth_runs where id=v_run and status='running') then raise exception 'growth:invalid_run'; end if;
  if length(btrim(coalesce(p->>'summary','')))<12 or length(btrim(coalesce(p->>'rationale','')))<20 then raise exception 'growth:insufficient_intervention'; end if;
  v_snap:=public.growth_tracker_snapshot(v_run);
  insert into public.growth_decisions(run_id,kind,subject_type,subject_id,summary,rationale,outcome,no_evidence_reason,decided_by,decided_at)
  values(v_run,'growth_intervention','growth_goal',(v_snap#>>'{goal,id}'),p->>'summary',p->>'rationale',coalesce(p->'outcome','{}'::jsonb),nullif(p->>'no_evidence_reason',''),'chatgpt-growth-tracker',now()) returning id into v_id;
  update public.growth_daily_metrics set recommendation=p->>'summary',evidence=coalesce(p->'evidence','{}'::jsonb) where run_id=v_run and snapshot_date=current_date;
  perform public.growth_tracker_link_artifact(v_run,'optimizer','decision',v_id::text,null,'created','move 60-day goal trajectory',coalesce((p->>'predicted_signups')::numeric,0),coalesce((p->>'predicted_plus')::numeric,0),jsonb_build_object('summary',p->>'summary'));
  return jsonb_build_object('id',v_id,'snapshot',v_snap);
end $$;

create or replace function public.growth_tracker_complete_run(p_run uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c record; snap jsonb;
begin
  if not exists(select 1 from growth_runs where id=p_run) then raise exception 'growth:not_found'; end if;
  select count(*) filter(where lane='scholarship') scholarships,count(*) filter(where lane='seo') seo,count(*) filter(where lane='commercial') commercial,count(*) filter(where lane='ambassador') ambassadors,count(*) filter(where lane='optimizer') optimizer into c from growth_run_artifacts where run_id=p_run;
  if c.scholarships<1 or c.seo<3 or c.commercial<5 or c.ambassadors<1 or c.optimizer<1 then raise exception 'growth:incomplete_daily_run'; end if;
  snap:=growth_tracker_snapshot(p_run);
  update growth_runs set status='completed',completed_at=now(),updated_at=now(),steps_done=array['scholarship','seo_africa','seo_europe','seo_americas','commercial_5','ambassadors','optimizer']::text[] where id=p_run;
  return jsonb_build_object('run_id',p_run,'status','completed','counts',jsonb_build_object('scholarships',c.scholarships,'seo',c.seo,'commercial',c.commercial,'ambassadors',c.ambassadors,'optimizer',c.optimizer),'snapshot',snap);
end $$;

revoke all on function public.growth_tracker_publish_seo(jsonb),public.growth_tracker_upsert_prospect(jsonb),public.growth_tracker_record_intervention(jsonb),public.growth_tracker_complete_run(uuid) from public;
grant execute on function public.growth_tracker_publish_seo(jsonb),public.growth_tracker_upsert_prospect(jsonb),public.growth_tracker_record_intervention(jsonb),public.growth_tracker_complete_run(uuid) to service_role;
