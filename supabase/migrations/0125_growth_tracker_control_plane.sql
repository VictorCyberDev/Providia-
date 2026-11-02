-- Providia Growth Tracker control plane
-- Additive bridge across the existing Growth Core, Growth OS, Newsroom, prospect CRM and ambassador systems.

create table if not exists public.growth_goals (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,79}$'),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  baseline_signups integer not null check (baseline_signups >= 0),
  baseline_plus integer not null check (baseline_plus >= 0),
  target_signups integer not null check (target_signups > 0),
  target_plus integer not null check (target_plus > 0),
  status text not null default 'active' check (status in ('draft','active','completed','paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

insert into public.growth_goals (slug,name,starts_on,ends_on,baseline_signups,baseline_plus,target_signups,target_plus,status)
select 'signup-12000-plus-2000-60d','12,000 signups + 2,000 Plus in 60 days',current_date,current_date + 59,
       (select count(*)::int from auth.users),
       (select count(*)::int from public.profiles where plan='plus' and (plus_until is null or plus_until > now())),
       12000,2000,'active'
where not exists (select 1 from public.growth_goals where slug='signup-12000-plus-2000-60d');

create table if not exists public.growth_run_artifacts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.growth_runs(id) on delete cascade,
  lane text not null check (lane in ('scholarship','seo','commercial','ambassador','optimizer')),
  artifact_type text not null check (artifact_type in ('opportunity','content_asset','prospect','outreach','ambassador_prospect','decision','experiment','other')),
  artifact_id text not null,
  region text,
  status text not null default 'created' check (status in ('planned','created','published','ready_for_review','approved','sent','measured','retired','failed')),
  objective text,
  predicted_signups numeric(12,2) not null default 0 check (predicted_signups >= 0),
  predicted_plus numeric(12,2) not null default 0 check (predicted_plus >= 0),
  actual_signups integer not null default 0 check (actual_signups >= 0),
  actual_plus integer not null default 0 check (actual_plus >= 0),
  revenue_minor bigint not null default 0,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(run_id,lane,artifact_type,artifact_id)
);
create index if not exists growth_run_artifacts_run_lane_idx on public.growth_run_artifacts(run_id,lane,created_at desc);

create table if not exists public.growth_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.growth_runs(id) on delete set null,
  goal_id uuid not null references public.growth_goals(id) on delete cascade,
  snapshot_date date not null,
  total_signups integer not null,
  total_plus integer not null,
  new_signups_since_start integer not null,
  new_plus_since_start integer not null,
  required_signups_to_date numeric(12,2) not null,
  required_plus_to_date numeric(12,2) not null,
  signup_pace_ratio numeric(12,4),
  plus_pace_ratio numeric(12,4),
  signup_to_plus_ratio numeric(12,4),
  sessions integer,
  recommendation text,
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence)='object'),
  created_at timestamptz not null default now(),
  unique(goal_id,snapshot_date)
);

alter table public.growth_content_assets add column if not exists growth_run_id uuid references public.growth_runs(id) on delete set null;
alter table public.growth_content_assets add column if not exists region text;
alter table public.growth_content_assets add column if not exists primary_keyword text;
alter table public.growth_content_assets add column if not exists search_intent text;
alter table public.growth_content_assets add column if not exists related_opportunity_slug text;
alter table public.growth_content_assets add column if not exists conversion_goal text;
alter table public.growth_content_assets add column if not exists cta_config jsonb not null default '{}'::jsonb;
alter table public.growth_content_assets add column if not exists meta_title text;
alter table public.growth_content_assets add column if not exists meta_description text;
alter table public.growth_content_assets add column if not exists published_at timestamptz;
create index if not exists growth_content_assets_growth_run_idx on public.growth_content_assets(growth_run_id);
create index if not exists growth_content_assets_region_date_idx on public.growth_content_assets(region,edition_date desc) where status='active';

alter table public.growth_prospects add column if not exists growth_run_id uuid references public.growth_runs(id) on delete set null;
alter table public.growth_prospects add column if not exists objective text;
alter table public.growth_prospects add column if not exists predicted_signups numeric(12,2) not null default 0;
alter table public.growth_prospects add column if not exists predicted_plus numeric(12,2) not null default 0;
alter table public.growth_prospects add column if not exists sponsored_seat_angle text;
alter table public.growth_prospects add column if not exists estimated_value_minor bigint;
alter table public.growth_prospects add column if not exists follow_up_angle text;
create index if not exists growth_prospects_growth_run_idx on public.growth_prospects(growth_run_id,prospect_type,stage);

alter table public.growth_outreach add column if not exists growth_run_id uuid references public.growth_runs(id) on delete set null;
create index if not exists growth_outreach_growth_run_idx on public.growth_outreach(growth_run_id,approval_state,status);

create or replace function public.growth_tracker_snapshot(p_run uuid default null)
returns jsonb
language plpgsql
security definer
set search_path=public,auth
as $$
declare
  g public.growth_goals%rowtype;
  total_u int;
  total_p int;
  day_no int;
  req_u numeric;
  req_p numeric;
  new_u int;
  new_p int;
  r public.growth_daily_metrics%rowtype;
begin
  select * into g from public.growth_goals where status='active' order by created_at desc limit 1;
  if not found then raise exception 'growth:no_active_goal'; end if;
  select count(*)::int into total_u from auth.users;
  select count(*)::int into total_p from public.profiles where plan='plus' and (plus_until is null or plus_until>now());
  day_no := greatest(1, least((current_date-g.starts_on)+1, (g.ends_on-g.starts_on)+1));
  new_u := greatest(0,total_u-g.baseline_signups);
  new_p := greatest(0,total_p-g.baseline_plus);
  req_u := g.target_signups::numeric * day_no / ((g.ends_on-g.starts_on)+1);
  req_p := g.target_plus::numeric * day_no / ((g.ends_on-g.starts_on)+1);
  insert into public.growth_daily_metrics(run_id,goal_id,snapshot_date,total_signups,total_plus,new_signups_since_start,new_plus_since_start,required_signups_to_date,required_plus_to_date,signup_pace_ratio,plus_pace_ratio,signup_to_plus_ratio)
  values(p_run,g.id,current_date,total_u,total_p,new_u,new_p,req_u,req_p,case when req_u>0 then new_u/req_u else null end,case when req_p>0 then new_p/req_p else null end,case when new_u>0 then new_p::numeric/new_u else null end)
  on conflict(goal_id,snapshot_date) do update set run_id=coalesce(excluded.run_id,growth_daily_metrics.run_id),total_signups=excluded.total_signups,total_plus=excluded.total_plus,new_signups_since_start=excluded.new_signups_since_start,new_plus_since_start=excluded.new_plus_since_start,required_signups_to_date=excluded.required_signups_to_date,required_plus_to_date=excluded.required_plus_to_date,signup_pace_ratio=excluded.signup_pace_ratio,plus_pace_ratio=excluded.plus_pace_ratio,signup_to_plus_ratio=excluded.signup_to_plus_ratio
  returning * into r;
  return jsonb_build_object('goal',jsonb_build_object('id',g.id,'slug',g.slug,'startsOn',g.starts_on,'endsOn',g.ends_on,'targetSignups',g.target_signups,'targetPlus',g.target_plus,'baselineSignups',g.baseline_signups,'baselinePlus',g.baseline_plus),'snapshot',to_jsonb(r),'requiredPerDay',jsonb_build_object('signups',round(g.target_signups::numeric/((g.ends_on-g.starts_on)+1),2),'plus',round(g.target_plus::numeric/((g.ends_on-g.starts_on)+1),2)));
end $$;

create or replace function public.growth_tracker_start_run(p_key text default null)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare r public.growth_runs%rowtype; k text;
begin
  k:=coalesce(nullif(p_key,''),'tracker:'||to_char(current_date,'YYYY-MM-DD'));
  insert into public.growth_runs(run_key,kind,status,plan,steps_done,cursor,operator_label)
  values(k,'daily','running','["scholarship","seo_africa","seo_europe","seo_americas","commercial_5","ambassadors","optimizer"]'::jsonb,array[]::text[],'{}'::jsonb,'chatgpt-growth-tracker')
  on conflict(run_key) do update set updated_at=now()
  returning * into r;
  return to_jsonb(r);
end $$;

create or replace function public.growth_tracker_link_artifact(p_run uuid,p_lane text,p_type text,p_id text,p_region text default null,p_status text default 'created',p_objective text default null,p_predicted_signups numeric default 0,p_predicted_plus numeric default 0,p_metadata jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare x uuid;
begin
  insert into public.growth_run_artifacts(run_id,lane,artifact_type,artifact_id,region,status,objective,predicted_signups,predicted_plus,metadata)
  values(p_run,p_lane,p_type,p_id,p_region,p_status,p_objective,greatest(0,p_predicted_signups),greatest(0,p_predicted_plus),coalesce(p_metadata,'{}'::jsonb))
  on conflict(run_id,lane,artifact_type,artifact_id) do update set region=excluded.region,status=excluded.status,objective=excluded.objective,predicted_signups=excluded.predicted_signups,predicted_plus=excluded.predicted_plus,metadata=excluded.metadata,updated_at=now()
  returning id into x; return x;
end $$;

revoke all on public.growth_goals, public.growth_run_artifacts, public.growth_daily_metrics from anon, authenticated;
grant select,insert,update,delete on public.growth_goals, public.growth_run_artifacts, public.growth_daily_metrics to service_role;
revoke all on function public.growth_tracker_snapshot(uuid) from public;
revoke all on function public.growth_tracker_start_run(text) from public;
revoke all on function public.growth_tracker_link_artifact(uuid,text,text,text,text,text,text,numeric,numeric,jsonb) from public;
grant execute on function public.growth_tracker_snapshot(uuid), public.growth_tracker_start_run(text), public.growth_tracker_link_artifact(uuid,text,text,text,text,text,text,numeric,numeric,jsonb) to service_role;
