-- Wire the 60-engine portfolio into existing Growth OS artifacts and first-party analytics.
-- Applied to production as growth_portfolio_wiring_and_ingestion.

alter table public.growth_content_assets add column if not exists engine_id uuid references public.growth_engine_registry(id) on delete set null;
alter table public.growth_prospects add column if not exists engine_id uuid references public.growth_engine_registry(id) on delete set null;
alter table public.growth_outreach add column if not exists engine_id uuid references public.growth_engine_registry(id) on delete set null;
alter table public.growth_run_artifacts add column if not exists engine_id uuid references public.growth_engine_registry(id) on delete set null;
create index if not exists growth_content_assets_engine_idx on public.growth_content_assets(engine_id);
create index if not exists growth_prospects_engine_idx on public.growth_prospects(engine_id);
create index if not exists growth_outreach_engine_idx on public.growth_outreach(engine_id);
create index if not exists growth_run_artifacts_engine_idx on public.growth_run_artifacts(engine_id);

create or replace function public.growth_product_for_path(p_path text) returns text
language sql immutable set search_path=public,pg_temp as $$
select case when p_path~'^/(learn)(/|$)' then 'learn' when p_path~'^/(careers?|app/career)(/|$)' then 'career'
when p_path~'^/(tools|check)(/|$)' then 'tools' when p_path~'^/(scholarships|s|guides)(/|$)' then 'scholarships'
when p_path~'^/(opportunities)(/|$)' then 'opportunities' when p_path~'^/(pricing|plus)(/|$)' then 'plus'
when p_path~'^/(partners|ambassador)(/|$)' then 'ambassador' else 'cross-product' end $$;

create or replace function public.growth_capture_analytics_journey() returns trigger
language plpgsql set search_path=public,pg_temp as $$ declare v_product text;v_engine uuid;begin
v_product:=public.growth_product_for_path(new.path);
select id into v_engine from public.growth_engine_registry where engine_key=new.utm_campaign limit 1;
if v_engine is null and new.utm_campaign is not null then select engine_id into v_engine from public.growth_content_assets where slug=new.utm_campaign limit 1;end if;
if v_product<>'cross-product' or new.kind='event' then insert into public.product_journey_events(anonymous_id,occurred_at,product,action,surface,object_type,object_id,engine_id,source,medium,campaign,metadata)values(coalesce(new.session_id,new.visitor),coalesce(new.at,now()),v_product,coalesce(new.name,new.kind),new.path,'analytics_event',new.id::text,v_engine,new.utm_source,new.utm_medium,new.utm_campaign,jsonb_build_object('country',new.country,'signed_in',new.signed_in,'plus',new.plus));end if;return new;end $$;
drop trigger if exists trg_growth_capture_analytics_journey on public.analytics_events;
create trigger trg_growth_capture_analytics_journey after insert on public.analytics_events for each row execute function public.growth_capture_analytics_journey();

create or replace function public.growth_enrich_signup_attribution() returns trigger
language plpgsql set search_path=public,pg_temp as $$ declare v_engine public.growth_engine_registry%rowtype;begin
if new.first_engine_key is null and new.first_campaign is not null then select * into v_engine from public.growth_engine_registry where engine_key=new.first_campaign limit 1;if found then new.first_engine_key:=v_engine.engine_key;new.first_product:=v_engine.product;end if;end if;
if new.last_engine_key is null and new.last_campaign is not null then select * into v_engine from public.growth_engine_registry where engine_key=new.last_campaign limit 1;if found then new.last_engine_key:=v_engine.engine_key;new.last_product:=v_engine.product;end if;end if;
if new.first_product is null and new.first_landing is not null then new.first_product:=public.growth_product_for_path(new.first_landing);end if;
if new.last_product is null and new.last_landing is not null then new.last_product:=public.growth_product_for_path(new.last_landing);end if;return new;end $$;
drop trigger if exists trg_growth_enrich_signup_attribution on public.signup_attribution;
create trigger trg_growth_enrich_signup_attribution before insert or update on public.signup_attribution for each row execute function public.growth_enrich_signup_attribution();

create or replace function public.growth_record_competitor_signal(p_competitor_slug text,p_run_id uuid,p_signal_type text,p_headline text,p_evidence_urls text[] default array[]::text[],p_evidence jsonb default '{}'::jsonb,p_impact_hypothesis text default null,p_response_engine_key text default null,p_response_action text default null,p_confidence numeric default .5) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$ declare v_competitor uuid;v_engine uuid;v_id uuid;begin
select id into v_competitor from public.growth_competitors where slug=p_competitor_slug and status<>'retired';if v_competitor is null then raise exception 'competitor not found';end if;
if p_response_engine_key is not null then select id into v_engine from public.growth_engine_registry where engine_key=p_response_engine_key and status<>'retired';end if;
insert into public.growth_competitor_observations(competitor_id,run_id,signal_type,headline,evidence_urls,evidence,impact_hypothesis,response_engine_id,response_action,confidence)values(v_competitor,p_run_id,p_signal_type,left(p_headline,300),coalesce(p_evidence_urls,array[]::text[]),coalesce(p_evidence,'{}'),p_impact_hypothesis,v_engine,p_response_action,greatest(0,least(1,p_confidence)))returning id into v_id;return v_id;end $$;

create or replace function public.growth_record_tool_run(p_tool_slug text,p_user_id uuid default null,p_anonymous_id text default null,p_growth_run_id uuid default null,p_result_summary jsonb default '{}'::jsonb,p_source text default null,p_medium text default null,p_campaign text default null) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$ declare v_tool public.growth_tool_definitions%rowtype;v_id uuid;begin
if p_user_id is null and nullif(trim(coalesce(p_anonymous_id,'')),'') is null then raise exception 'user or anonymous id required';end if;
select * into v_tool from public.growth_tool_definitions where slug=p_tool_slug and status='active';if not found then raise exception 'active tool not found';end if;
insert into public.growth_tool_runs(tool_id,user_id,anonymous_id,growth_run_id,engine_id,source,medium,campaign,result_summary)values(v_tool.id,p_user_id,nullif(trim(coalesce(p_anonymous_id,'')),''),p_growth_run_id,v_tool.engine_id,p_source,p_medium,p_campaign,coalesce(p_result_summary,'{}'))returning id into v_id;return v_id;end $$;

create or replace function public.growth_verify_external_credential(p_credential_id uuid,p_skills text[]) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$ declare v public.external_credentials%rowtype;s text;begin
select * into v from public.external_credentials where id=p_credential_id for update;if not found then raise exception 'credential not found';end if;
if p_skills is null or cardinality(p_skills)=0 then raise exception 'at least one normalized skill is required';end if;
foreach s in array p_skills loop if s!~'^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'invalid normalized skill: %',s;end if;end loop;
delete from public.learner_evidence where user_id=v.user_id and kind='external_validated' and source_ref=('credential:'||v.id::text);
foreach s in array p_skills loop insert into public.learner_evidence(user_id,skill,kind,authority,source_ref,metadata)values(v.user_id,s,'external_validated','external','credential:'||v.id::text,jsonb_build_object('provider',v.provider,'title',v.title,'issuer',v.issuer,'credential_url',v.credential_url));end loop;
update public.external_credentials set verification_status='verified',skills=p_skills,updated_at=now() where id=v.id;return v.id;end $$;

create or replace function public.growth_assign_ambassador_mission(p_ambassador_id uuid,p_mission_key text,p_growth_run_id uuid default null,p_due_at timestamptz default null) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$ declare v_template public.ambassador_mission_templates%rowtype;v_id uuid;begin
if not exists(select 1 from public.ambassadors where id=p_ambassador_id) then raise exception 'ambassador not found';end if;
select * into v_template from public.ambassador_mission_templates where mission_key=p_mission_key and status='active';if not found then raise exception 'active mission template not found';end if;
insert into public.ambassador_missions(ambassador_id,template_id,growth_run_id,due_at,target_value)values(p_ambassador_id,v_template.id,p_growth_run_id,p_due_at,v_template.default_target)returning id into v_id;return v_id;end $$;

revoke execute on function public.growth_product_for_path(text) from public,anon,authenticated;
revoke execute on function public.growth_capture_analytics_journey() from public,anon,authenticated;
revoke execute on function public.growth_enrich_signup_attribution() from public,anon,authenticated;
revoke execute on function public.growth_record_competitor_signal(text,uuid,text,text,text[],jsonb,text,text,text,numeric) from public,anon,authenticated;
revoke execute on function public.growth_record_tool_run(text,uuid,text,uuid,jsonb,text,text,text) from public,anon,authenticated;
revoke execute on function public.growth_verify_external_credential(uuid,text[]) from public,anon,authenticated;
revoke execute on function public.growth_assign_ambassador_mission(uuid,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.growth_product_for_path(text) to service_role;
grant execute on function public.growth_record_competitor_signal(text,uuid,text,text,text[],jsonb,text,text,text,numeric) to service_role;
grant execute on function public.growth_record_tool_run(text,uuid,text,uuid,jsonb,text,text,text) to service_role;
grant execute on function public.growth_verify_external_credential(uuid,text[]) to service_role;
grant execute on function public.growth_assign_ambassador_mission(uuid,text,uuid,timestamptz) to service_role;
