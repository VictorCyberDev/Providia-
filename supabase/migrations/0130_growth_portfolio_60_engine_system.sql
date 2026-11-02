-- Providia Growth Portfolio: 60 conversion engines feeding the unified growth goal.
-- Applied to production as growth_portfolio_60_engine_system.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.growth_engine_registry (
  id uuid primary key default gen_random_uuid(), engine_key text not null unique, name text not null,
  portfolio text not null, product text not null, market text not null default 'global', persona text,
  channel text not null, funnel_stage text not null, objective text,
  status text not null default 'active' check (status in ('active','testing','paused','retired')),
  expected_signup_value numeric(12,2) not null default 0, expected_plus_value numeric(12,2) not null default 0,
  execution_cost numeric(12,2) not null default 1 check (execution_cost >= 0),
  confidence numeric(6,4) not null default 0.5 check (confidence between 0 and 1),
  manual_weight numeric(8,4) not null default 1 check (manual_weight > 0), observed_conversion_rate numeric(8,6),
  last_run_id uuid references public.growth_runs(id) on delete set null, last_run_at timestamptz,
  last_result jsonb not null default '{}'::jsonb, seven_day_result jsonb not null default '{}'::jsonb,
  thirty_day_result jsonb not null default '{}'::jsonb, experiment_status text, verdict text, next_action text,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists growth_engine_registry_portfolio_status_idx on public.growth_engine_registry(portfolio,status);
create index if not exists growth_engine_registry_product_status_idx on public.growth_engine_registry(product,status);

create table if not exists public.growth_engine_observations (
  id uuid primary key default gen_random_uuid(), engine_id uuid not null references public.growth_engine_registry(id) on delete cascade,
  run_id uuid references public.growth_runs(id) on delete set null, observed_on date not null default current_date,
  impressions bigint not null default 0 check (impressions >= 0), sessions bigint not null default 0 check (sessions >= 0),
  signups bigint not null default 0 check (signups >= 0), activated bigint not null default 0 check (activated >= 0),
  plus_conversions bigint not null default 0 check (plus_conversions >= 0), revenue_minor bigint not null default 0,
  cost_minor bigint not null default 0, evidence jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists growth_engine_observations_engine_date_idx on public.growth_engine_observations(engine_id,observed_on desc);
create index if not exists growth_engine_observations_run_idx on public.growth_engine_observations(run_id);

create table if not exists public.growth_allocations (
  id uuid primary key default gen_random_uuid(), run_id uuid not null references public.growth_runs(id) on delete cascade,
  engine_id uuid not null references public.growth_engine_registry(id) on delete cascade, rank integer not null check (rank > 0),
  score numeric(16,6) not null, capacity_share numeric(8,6), action text, rationale text,
  expected_signups numeric(12,2) not null default 0, expected_plus numeric(12,2) not null default 0,
  expected_revenue_minor bigint not null default 0,
  status text not null default 'allocated' check (status in ('allocated','executing','completed','skipped','failed')),
  result jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), unique(run_id,engine_id)
);
create index if not exists growth_allocations_run_rank_idx on public.growth_allocations(run_id,rank);

create table if not exists public.product_journey_events (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade, anonymous_id text,
  occurred_at timestamptz not null default now(),
  product text not null check (product in ('scholarships','opportunities','learn','career','tools','plus','referral','ambassador','institutional','cross-product')),
  action text not null, surface text, object_type text, object_id text, prior_product text, next_product text,
  engine_id uuid references public.growth_engine_registry(id) on delete set null,
  growth_run_id uuid references public.growth_runs(id) on delete set null, source text, medium text, campaign text,
  metadata jsonb not null default '{}'::jsonb, constraint product_journey_identity_ck check (user_id is not null or anonymous_id is not null)
);
create index if not exists product_journey_user_time_idx on public.product_journey_events(user_id,occurred_at desc);
create index if not exists product_journey_engine_time_idx on public.product_journey_events(engine_id,occurred_at desc);
create index if not exists product_journey_product_action_idx on public.product_journey_events(product,action,occurred_at desc);

alter table public.signup_attribution add column if not exists first_engine_key text;
alter table public.signup_attribution add column if not exists last_engine_key text;
alter table public.signup_attribution add column if not exists first_product text;
alter table public.signup_attribution add column if not exists last_product text;

create table if not exists public.growth_competitors (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null, category text not null,
  homepage_url text, products jsonb not null default '[]'::jsonb, markets text[] not null default array['global']::text[],
  status text not null default 'watching' check (status in ('watching','priority','paused','retired')),
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.growth_competitor_observations (
  id uuid primary key default gen_random_uuid(), competitor_id uuid not null references public.growth_competitors(id) on delete cascade,
  run_id uuid references public.growth_runs(id) on delete set null, observed_at timestamptz not null default now(),
  signal_type text not null check (signal_type in ('pricing','feature','partnership','seo','ambassador','creator','free_tool','market','campaign','product','other')),
  headline text not null, evidence_urls text[] not null default array[]::text[], evidence jsonb not null default '{}'::jsonb,
  impact_hypothesis text, response_engine_id uuid references public.growth_engine_registry(id) on delete set null, response_action text,
  confidence numeric(6,4) not null default 0.5 check (confidence between 0 and 1),
  status text not null default 'observed' check (status in ('observed','actioned','dismissed')), created_at timestamptz not null default now()
);
create index if not exists growth_competitor_obs_competitor_time_idx on public.growth_competitor_observations(competitor_id,observed_at desc);

create table if not exists public.external_credentials (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null, title text not null, issuer text, credential_id text, credential_url text, issued_on date, expires_on date,
  verification_status text not null default 'self_reported' check (verification_status in ('self_reported','pending','verified','rejected','expired')),
  skills text[] not null default array[]::text[], evidence jsonb not null default '{}'::jsonb, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists external_credentials_user_idx on public.external_credentials(user_id,created_at desc);
create index if not exists external_credentials_provider_idx on public.external_credentials(provider);
create unique index if not exists external_credentials_user_provider_credential_uidx on public.external_credentials(user_id,provider,credential_id) where credential_id is not null;

create table if not exists public.growth_tool_definitions (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null, description text not null, category text not null,
  status text not null default 'active' check (status in ('draft','active','paused','retired')), product_target text not null, conversion_goal text not null,
  input_schema jsonb not null default '{}'::jsonb, output_schema jsonb not null default '{}'::jsonb, scoring_config jsonb not null default '{}'::jsonb,
  cta_config jsonb not null default '{}'::jsonb, seo_config jsonb not null default '{}'::jsonb,
  engine_id uuid references public.growth_engine_registry(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.growth_tool_runs (
  id uuid primary key default gen_random_uuid(), tool_id uuid not null references public.growth_tool_definitions(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null, anonymous_id text,
  growth_run_id uuid references public.growth_runs(id) on delete set null, engine_id uuid references public.growth_engine_registry(id) on delete set null,
  source text, medium text, campaign text, result_summary jsonb not null default '{}'::jsonb, conversion_event text,
  created_at timestamptz not null default now(), constraint growth_tool_run_identity_ck check (user_id is not null or anonymous_id is not null)
);
create index if not exists growth_tool_runs_tool_time_idx on public.growth_tool_runs(tool_id,created_at desc);
create index if not exists growth_tool_runs_user_time_idx on public.growth_tool_runs(user_id,created_at desc);

create table if not exists public.ambassador_mission_templates (
  id uuid primary key default gen_random_uuid(), mission_key text not null unique, name text not null, description text not null,
  objective text not null, target_metric text not null, default_target numeric(12,2) not null default 1, points integer not null default 0,
  status text not null default 'active' check (status in ('active','paused','retired')), engine_id uuid references public.growth_engine_registry(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table if not exists public.ambassador_missions (
  id uuid primary key default gen_random_uuid(), ambassador_id uuid not null references public.ambassadors(id) on delete cascade,
  campaign_id uuid references public.ambassador_campaigns(id) on delete set null,
  template_id uuid not null references public.ambassador_mission_templates(id) on delete restrict,
  growth_run_id uuid references public.growth_runs(id) on delete set null, assigned_at timestamptz not null default now(), due_at timestamptz,
  status text not null default 'assigned' check (status in ('assigned','in_progress','submitted','verified','rejected','expired')),
  target_value numeric(12,2) not null default 1, actual_value numeric(12,2) not null default 0, evidence jsonb not null default '{}'::jsonb,
  attributed_signups integer not null default 0, attributed_activations integer not null default 0, attributed_plus integer not null default 0,
  completed_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists ambassador_missions_ambassador_status_idx on public.ambassador_missions(ambassador_id,status);
create index if not exists ambassador_missions_run_idx on public.ambassador_missions(growth_run_id);

alter table public.growth_engine_registry enable row level security;
alter table public.growth_engine_observations enable row level security;
alter table public.growth_allocations enable row level security;
alter table public.product_journey_events enable row level security;
alter table public.growth_competitors enable row level security;
alter table public.growth_competitor_observations enable row level security;
alter table public.external_credentials enable row level security;
alter table public.growth_tool_definitions enable row level security;
alter table public.growth_tool_runs enable row level security;
alter table public.ambassador_mission_templates enable row level security;
alter table public.ambassador_missions enable row level security;

revoke all on public.growth_engine_registry,public.growth_engine_observations,public.growth_allocations,public.growth_competitors,public.growth_competitor_observations,public.growth_tool_definitions,public.growth_tool_runs,public.ambassador_mission_templates from anon,authenticated,public;
grant select,insert,update,delete on public.growth_engine_registry,public.growth_engine_observations,public.growth_allocations,public.growth_competitors,public.growth_competitor_observations,public.growth_tool_definitions,public.growth_tool_runs,public.ambassador_mission_templates to service_role;
revoke all on public.product_journey_events from anon,authenticated,public;
grant select,insert,update,delete on public.product_journey_events to service_role;

revoke all on public.external_credentials from anon,authenticated,public;
grant select,insert,update,delete on public.external_credentials to authenticated,service_role;
create policy "credentials own select" on public.external_credentials for select to authenticated using ((select auth.uid())=user_id);
create policy "credentials own insert" on public.external_credentials for insert to authenticated with check ((select auth.uid()) is not null and (select auth.uid())=user_id);
create policy "credentials own update" on public.external_credentials for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "credentials own delete" on public.external_credentials for delete to authenticated using ((select auth.uid())=user_id);

revoke all on public.ambassador_missions from anon,authenticated,public;
grant select,insert,update,delete on public.ambassador_missions to service_role;
grant select on public.ambassador_missions to authenticated;
create policy "ambassador own missions select" on public.ambassador_missions for select to authenticated using (exists(select 1 from public.ambassadors a where a.id=ambassador_id and a.user_id=(select auth.uid())));

insert into public.growth_engine_registry(engine_key,name,portfolio,product,market,channel,funnel_stage,status,expected_signup_value,expected_plus_value,execution_cost,confidence,manual_weight) values
('scholarship-new','New scholarship demand','scholarship-demand','scholarships','global','search','awareness','active',4,1,1,.65,1.15),('scholarship-closing','Closing-soon scholarship demand','scholarship-demand','scholarships','global','search','consideration','active',4,1,1,.65,1.15),('scholarship-country','Country scholarship hubs','scholarship-demand','scholarships','global','search','awareness','active',4,1,1,.65,1.15),('scholarship-degree','Degree-level scholarship hubs','scholarship-demand','scholarships','global','search','awareness','active',4,1,1,.65,1.15),('scholarship-funded','Fully-funded scholarship hubs','scholarship-demand','scholarships','global','search','consideration','active',4,1,1,.65,1.15),('scholarship-eligibility','Eligibility-specific scholarship pages','scholarship-demand','scholarships','global','search','consideration','active',4,1,1,.65,1.15),
('coursera-intercept','Coursera intent interception','competitive-interception','learn','global','search','awareness','active',4,1,2,.65,1.1),('udemy-intercept','Udemy intent interception','competitive-interception','learn','global','search','awareness','active',4,1,2,.65,1.1),('edx-intercept','edX intent interception','competitive-interception','learn','global','search','awareness','active',4,1,2,.65,1.1),('linkedin-learning-intercept','LinkedIn Learning intent interception','competitive-interception','learn','global','search','awareness','active',4,1,2,.65,1.1),('scholarshipportal-intercept','ScholarshipPortal intent interception','competitive-interception','scholarships','global','search','awareness','active',4,1,2,.65,1.1),('opportunitydesk-intercept','OpportunityDesk intent interception','competitive-interception','opportunities','global','search','awareness','active',4,1,2,.65,1.1),
('learn-skill-gap','Skill-gap pages','learn-acquisition','learn','global','search','consideration','active',4,1,1,.65,1.15),('learn-role-path','Role learning paths','learn-acquisition','learn','global','search','consideration','active',4,1,1,.65,1.15),('learn-micro-lessons','Free micro-lessons','learn-acquisition','learn','global','product','activation','active',4,1,1,.65,1.15),('learn-assessment','Skill assessments','learn-acquisition','learn','global','tool','activation','active',4,1,1,.65,1.15),('learn-cert-prep','Certification preparation','learn-acquisition','learn','global','search','consideration','active',4,1,1,.65,1.15),('learn-course-job','Course-to-job mapping','learn-acquisition','learn','global','search','consideration','active',4,1,1,.65,1.15),
('career-role-explorer','Role explorer','career-acquisition','career','global','search','awareness','active',4,1,1,.65,1.15),('career-salary','Salary and career intelligence','career-acquisition','career','global','search','awareness','active',4,1,1,.65,1.15),('career-skills','Role skill requirements','career-acquisition','career','global','search','consideration','active',4,1,1,.65,1.15),('career-switch','Career switching paths','career-acquisition','career','global','search','consideration','active',4,1,1,.65,1.15),('career-graduate-jobs','Graduate job discovery','career-acquisition','career','global','search','activation','active',4,1,1,.65,1.15),('career-internship-path','Internship and fellowship career paths','career-acquisition','career','global','search','activation','active',4,1,1,.65,1.15),
('tool-eligibility','Scholarship eligibility checker','free-tools','tools','global','tool','activation','active',5,1,1,.65,1.25),('tool-readiness','Opportunity readiness scorer','free-tools','tools','global','tool','activation','active',5,1,1,.65,1.25),('tool-deadline','Deadline planner','free-tools','tools','global','tool','activation','active',5,1,1,.65,1.25),('tool-cv-role','CV vs role checker','free-tools','tools','global','tool','activation','active',5,1,1,.65,1.25),('tool-statement','Statement diagnostic','free-tools','tools','global','tool','activation','active',5,1,1,.65,1.25),('tool-career-fit','Career-fit and skills-gap assessment','free-tools','tools','global','tool','activation','active',5,1,1,.65,1.25),
('pseo-country-degree','Country × degree pages','programmatic-seo','cross-product','global','search','awareness','active',4,1,1,.65,1.1),('pseo-country-career','Country × career pages','programmatic-seo','career','global','search','awareness','active',4,1,1,.65,1.1),('pseo-scholarship-eligibility','Scholarship × eligibility pages','programmatic-seo','scholarships','global','search','consideration','active',4,1,1,.65,1.1),('pseo-career-skill','Career × skill pages','programmatic-seo','career','global','search','consideration','active',4,1,1,.65,1.1),('pseo-course-career','Course × career pages','programmatic-seo','learn','global','search','consideration','active',4,1,1,.65,1.1),('pseo-institution-opportunity','Institution × opportunity pages','programmatic-seo','opportunities','global','search','awareness','active',4,1,1,.65,1.1),
('viral-opportunity-share','Share saved opportunity','product-led-distribution','scholarships','global','referral','referral','active',5,1,1,.65,1.2),('viral-readiness-share','Share readiness result','product-led-distribution','tools','global','referral','referral','active',5,1,1,.65,1.2),('viral-study-partner','Invite study partner','product-led-distribution','learn','global','referral','referral','active',5,1,1,.65,1.2),('viral-career-roadmap','Share career roadmap','product-led-distribution','career','global','referral','referral','active',5,1,1,.65,1.2),('viral-referral-reward','Referral rewards','product-led-distribution','cross-product','global','referral','referral','active',5,1,1,.65,1.2),('viral-progress-card','Public achievement and progress card','product-led-distribution','cross-product','global','referral','referral','active',5,1,1,.65,1.2),
('ambassador-campus','Campus ambassadors','community-ambassadors','cross-product','global','ambassador','acquisition','active',8,1,2,.65,1.3),('ambassador-faculty','Faculty champions','community-ambassadors','cross-product','global','partner','acquisition','active',8,1,2,.65,1.3),('ambassador-union','Student union partnerships','community-ambassadors','cross-product','global','partner','acquisition','active',8,1,2,.65,1.3),('ambassador-clubs','Student club partnerships','community-ambassadors','cross-product','global','partner','acquisition','active',8,1,2,.65,1.3),('ambassador-community','WhatsApp/community leaders','community-ambassadors','cross-product','global','community','acquisition','active',8,1,2,.65,1.3),('ambassador-creators','Creator affiliates','community-ambassadors','cross-product','global','creator','acquisition','active',8,1,2,.65,1.3),
('b2b-universities','University deployments','institutional-b2b','institutional','global','sales','acquisition','active',8,2,3,.65,1.35),('b2b-ngos','NGO sponsored access','institutional-b2b','institutional','global','sales','acquisition','active',8,2,3,.65,1.35),('b2b-providers','Scholarship provider partnerships','institutional-b2b','institutional','global','sales','acquisition','active',8,2,3,.65,1.35),('b2b-governments','Government youth programmes','institutional-b2b','institutional','global','sales','acquisition','active',8,2,3,.65,1.35),('b2b-employers','Employer graduate pipelines','institutional-b2b','institutional','global','sales','acquisition','active',8,2,3,.65,1.35),('b2b-sponsored-seats','Sponsored Plus seat programmes','institutional-b2b','plus','global','sales','monetization','active',8,2,3,.65,1.35),
('life-onboarding','Onboarding personalization','lifecycle-monetization','cross-product','global','lifecycle','activation','active',4,2,1,.65,1.25),('life-deadline-alerts','Deadline alerts','lifecycle-monetization','scholarships','global','lifecycle','retention','active',4,2,1,.65,1.25),('life-weekly-digest','Weekly opportunity digest','lifecycle-monetization','opportunities','global','lifecycle','retention','active',4,2,1,.65,1.25),('life-learn-career','Learn → Career cross-sell','lifecycle-monetization','cross-product','global','product','activation','active',4,2,1,.65,1.25),('life-scholarship-plus','Scholarship → Plus conversion','lifecycle-monetization','plus','global','product','monetization','active',4,2,1,.65,1.25),('life-reactivation','Reactivation and win-back','lifecycle-monetization','cross-product','global','lifecycle','retention','active',4,2,1,.65,1.25)
on conflict(engine_key) do update set name=excluded.name,portfolio=excluded.portfolio,product=excluded.product,market=excluded.market,channel=excluded.channel,funnel_stage=excluded.funnel_stage,status=excluded.status,expected_signup_value=excluded.expected_signup_value,expected_plus_value=excluded.expected_plus_value,execution_cost=excluded.execution_cost,confidence=excluded.confidence,manual_weight=excluded.manual_weight,updated_at=now();

insert into public.growth_competitors(slug,name,category,homepage_url,products,status) values
('coursera','Coursera','learning','https://www.coursera.org','["courses","certificates","degrees","enterprise"]','priority'),('udemy','Udemy','learning','https://www.udemy.com','["courses","business"]','watching'),('edx','edX','learning','https://www.edx.org','["courses","certificates","degrees"]','watching'),('linkedin-learning','LinkedIn Learning','learning-career','https://www.linkedin.com/learning','["courses","career"]','priority'),('scholarshipportal','ScholarshipPortal','scholarships','https://www.scholarshipportal.com','["scholarships"]','priority'),('opportunitydesk','Opportunity Desk','opportunities','https://opportunitydesk.org','["opportunities"]','priority'),('afterschoolafrica','After School Africa','opportunities','https://www.afterschoolafrica.com','["scholarships","opportunities"]','watching'),('studyportals','Studyportals','study-discovery','https://www.studyportals.com','["degrees","scholarships"]','watching'),('handshake','Handshake','career','https://joinhandshake.com','["jobs","campus-career"]','watching'),('simplify','Simplify','career','https://simplify.jobs','["jobs","applications"]','watching'),('linkedin-jobs','LinkedIn Jobs','career','https://www.linkedin.com/jobs','["jobs","network"]','priority'),('indeed','Indeed','career','https://www.indeed.com','["jobs"]','watching'),('quizlet','Quizlet','learning','https://quizlet.com','["study","ai-learning"]','watching'),('khan-academy','Khan Academy','learning','https://www.khanacademy.org','["learning","schools"]','watching'),('canva-education','Canva Education','education','https://www.canva.com/education','["education","design","institutional"]','watching'),('duolingo','Duolingo','learning','https://www.duolingo.com','["learning","subscriptions"]','watching'),('notion','Notion','productivity-education','https://www.notion.so','["productivity","campus"]','watching'),('github-education','GitHub Education','education-developer','https://github.com/education','["students","educators","bundles"]','watching'),('hubspot','HubSpot','growth-tools','https://www.hubspot.com','["free-tools","academy","crm"]','watching')
on conflict(slug) do update set name=excluded.name,category=excluded.category,homepage_url=excluded.homepage_url,products=excluded.products,status=excluded.status,updated_at=now();

insert into public.growth_tool_definitions(slug,name,description,category,status,product_target,conversion_goal,engine_id,cta_config,seo_config)
select v.slug,v.name,v.description,v.category,'active',v.target,v.goal,e.id,jsonb_build_object('primary','Save this result','secondary','Create free account'),jsonb_build_object('indexable',true,'intent',v.intent)
from(values
('scholarship-eligibility-checker','Scholarship Eligibility Checker','Check likely eligibility against verified scholarship requirements.','scholarships','scholarships','signup','eligibility','tool-eligibility'),
('opportunity-readiness-score','Opportunity Readiness Score','Measure readiness and reveal the next evidence or skill gap to close.','readiness','cross-product','activation','readiness','tool-readiness'),
('deadline-planner','Deadline Planner','Turn an opportunity deadline into a preparation timeline.','planning','scholarships','signup','deadline planning','tool-deadline'),
('cv-role-checker','CV vs Role Checker','Compare a CV profile with a target role and identify missing signals.','career','career','signup','cv role fit','tool-cv-role'),
('statement-diagnostic','Statement Diagnostic','Assess a personal statement against application requirements and evidence quality.','applications','opportunities','signup','statement quality','tool-statement'),
('career-fit-skills-gap','Career Fit & Skills Gap','Map current evidence to career paths and recommend Learn steps.','career','career','cross_product_activation','career fit','tool-career-fit'))v(slug,name,description,category,target,goal,intent,engine_key)
join public.growth_engine_registry e on e.engine_key=v.engine_key
on conflict(slug) do update set name=excluded.name,description=excluded.description,category=excluded.category,status=excluded.status,product_target=excluded.product_target,conversion_goal=excluded.conversion_goal,engine_id=excluded.engine_id,cta_config=excluded.cta_config,seo_config=excluded.seo_config,updated_at=now();

insert into public.ambassador_mission_templates(mission_key,name,description,objective,target_metric,default_target,points,engine_id)
select v.mission_key,v.name,v.description,v.objective,v.metric,v.target,v.points,e.id from(values
('discovery-night','Scholarship Discovery Night','Run a campus session that helps students discover and save matched opportunities.','qualified activation','activated_students',30::numeric,100),('onboard-50','Onboard 50 Students','Bring 50 qualified students through signup and profile completion.','user acquisition','qualified_signups',50::numeric,150),('readiness-workshop','Readiness Workshop','Run a CV, eligibility or readiness workshop using Providia tools.','tool activation','tool_activations',25::numeric,100),('club-partnerships','Two Campus Club Partnerships','Secure two active student-club or society distribution partnerships.','distribution','club_partnerships',2::numeric,120),('opportunity-roundup','Campus Opportunity Roundup','Publish and distribute a campus-relevant verified opportunity roundup.','distribution','qualified_views',100::numeric,75),('career-office-intro','Career Office Introduction','Create a qualified introduction to a faculty, career office or student affairs decision-maker.','institutional pipeline','qualified_introductions',1::numeric,150))v(mission_key,name,description,objective,metric,target,points)
join public.growth_engine_registry e on e.engine_key='ambassador-campus'
on conflict(mission_key) do update set name=excluded.name,description=excluded.description,objective=excluded.objective,target_metric=excluded.target_metric,default_target=excluded.default_target,points=excluded.points,engine_id=excluded.engine_id;

create or replace function public.growth_allocate_engines(p_run_id uuid,p_limit integer default 12) returns table(engine_key text,allocation_rank integer,allocation_score numeric)
language plpgsql security definer set search_path=public,pg_temp as $$ begin
if p_limit<1 or p_limit>30 then raise exception 'p_limit must be between 1 and 30'; end if;
if not exists(select 1 from public.growth_runs where id=p_run_id) then raise exception 'growth run not found'; end if;
delete from public.growth_allocations where run_id=p_run_id;
return query with recent as(select o.engine_id,sum(o.signups)::numeric signups,sum(o.plus_conversions)::numeric plus_conversions,sum(o.sessions)::numeric sessions from public.growth_engine_observations o where o.observed_on>=current_date-30 group by o.engine_id),scored as(select e.*,(((e.expected_signup_value+(e.expected_plus_value*6))*e.confidence*e.manual_weight)+case when coalesce(r.sessions,0)>0 then(coalesce(r.signups,0)/r.sessions)*100 else 0 end+case when e.last_run_at is null then 8 when e.last_run_at<now()-interval '7 days' then 4 else 0 end-(e.execution_cost*1.5))::numeric score from public.growth_engine_registry e left join recent r on r.engine_id=e.id where e.status in('active','testing')),diversified as(select s.*,row_number()over(partition by s.portfolio order by s.score desc,s.engine_key) portfolio_rank from scored s),chosen as(select d.* from diversified d where d.portfolio_rank<=2 order by d.score desc,d.portfolio,d.engine_key limit p_limit),ins as(insert into public.growth_allocations(run_id,engine_id,rank,score,capacity_share,expected_signups,expected_plus,action,rationale) select p_run_id,c.id,row_number()over(order by c.score desc,c.engine_key)::int,c.score,(1.0/greatest(1,count(*)over()))::numeric,c.expected_signup_value,c.expected_plus_value,coalesce(c.next_action,'Execute the highest-value current tactic for this engine.'),'Allocator score combines expected signup value, Plus value, confidence, observed conversion, freshness, cost and manual strategic weight.' from chosen c returning engine_id,rank,score) select e.engine_key,i.rank,i.score from ins i join public.growth_engine_registry e on e.id=i.engine_id order by i.rank; end $$;

create or replace function public.growth_record_engine_observation(p_engine_key text,p_run_id uuid,p_impressions bigint default 0,p_sessions bigint default 0,p_signups bigint default 0,p_activated bigint default 0,p_plus bigint default 0,p_revenue_minor bigint default 0,p_cost_minor bigint default 0,p_evidence jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$ declare v_engine uuid;v_id uuid;begin select id into v_engine from public.growth_engine_registry where engine_key=p_engine_key and status<>'retired';if v_engine is null then raise exception 'growth engine not found';end if;insert into public.growth_engine_observations(engine_id,run_id,impressions,sessions,signups,activated,plus_conversions,revenue_minor,cost_minor,evidence)values(v_engine,p_run_id,greatest(p_impressions,0),greatest(p_sessions,0),greatest(p_signups,0),greatest(p_activated,0),greatest(p_plus,0),p_revenue_minor,p_cost_minor,coalesce(p_evidence,'{}'))returning id into v_id;update public.growth_engine_registry set last_run_id=p_run_id,last_run_at=now(),last_result=jsonb_build_object('signups',greatest(p_signups,0),'activated',greatest(p_activated,0),'plus',greatest(p_plus,0),'revenue_minor',p_revenue_minor),updated_at=now() where id=v_engine;return v_id;end $$;
revoke execute on function public.growth_allocate_engines(uuid,integer) from public,anon,authenticated;
revoke execute on function public.growth_record_engine_observation(text,uuid,bigint,bigint,bigint,bigint,bigint,bigint,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.growth_allocate_engines(uuid,integer) to service_role;
grant execute on function public.growth_record_engine_observation(text,uuid,bigint,bigint,bigint,bigint,bigint,bigint,bigint,jsonb) to service_role;
