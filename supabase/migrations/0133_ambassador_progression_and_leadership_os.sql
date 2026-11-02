-- Progressive ambassador operating system: levels, rewards, verified-impact progression,
-- onboarding missions, earning gates and admin/campus read models.

create table if not exists public.ambassador_levels (
  level_key text primary key,
  rank integer not null unique check (rank between 1 and 20),
  name text not null,
  tagline text not null default '',
  min_qualified_activations integer not null default 0 check (min_qualified_activations >= 0),
  min_completed_missions integer not null default 0 check (min_completed_missions >= 0),
  min_plus_conversions integer not null default 0 check (min_plus_conversions >= 0),
  earnings_enabled boolean not null default false,
  leadership_enabled boolean not null default false,
  benefits jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.ambassador_levels(level_key,rank,name,tagline,min_qualified_activations,min_completed_missions,min_plus_conversions,earnings_enabled,leadership_enabled,benefits)
values
 ('starter',1,'Starter','Learn the system and make your first verified impact.',0,0,0,false,false,'["Ambassador workspace","Starter missions","Approved campaign assets","Providia Plus while active"]'),
 ('builder',2,'Builder','Prove you can consistently activate people, not just attract clicks.',10,1,0,false,false,'["Builder badge","Advanced playbooks","Community recognition","Priority training access"]'),
 ('operator',3,'Operator','Run repeatable campus growth and unlock earning eligibility.',30,3,1,true,false,'["Earnings eligibility","Verified impact certificate","Partner opportunity alerts","Featured ambassador eligibility"]'),
 ('campus-lead',4,'Campus Lead','Lead a campus market and help other ambassadors execute.',75,6,2,true,true,'["Campus leadership status","Mentor newer ambassadors","Leadership reference eligibility","Priority partner introductions"]'),
 ('regional-lead',5,'Regional Lead','Scale proven playbooks across multiple communities.',200,12,5,true,true,'["Regional leadership status","Strategic sessions with Providia","Early access to initiatives","Priority consideration for partner and industry opportunities"]')
on conflict (level_key) do update set rank=excluded.rank,name=excluded.name,tagline=excluded.tagline,min_qualified_activations=excluded.min_qualified_activations,min_completed_missions=excluded.min_completed_missions,min_plus_conversions=excluded.min_plus_conversions,earnings_enabled=excluded.earnings_enabled,leadership_enabled=excluded.leadership_enabled,benefits=excluded.benefits,active=true;

create table if not exists public.ambassador_reward_catalog (
  reward_key text primary key,
  name text not null,
  description text not null,
  unlock_level text not null references public.ambassador_levels(level_key),
  reward_kind text not null check (reward_kind in ('access','recognition','earning','leadership','career','product')),
  fulfillment text not null default 'automatic' check (fulfillment in ('automatic','admin_review','inventory_dependent')),
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

insert into public.ambassador_reward_catalog(reward_key,name,description,unlock_level,reward_kind,fulfillment,metadata)
values
 ('active-plus','Providia Plus access','Active ambassadors receive program Plus access while eligible under program policy.','starter','product','admin_review','{}'),
 ('builder-badge','Builder recognition','A visible milestone recognizing verified community impact.','builder','recognition','automatic','{}'),
 ('earnings','Earnings eligibility','Become eligible for approved ambassador commission campaigns after the quality gate.','operator','earning','automatic','{"note":"Eligibility does not guarantee earnings; commissions depend on approved attributable outcomes."}'),
 ('impact-certificate','Verified impact certificate','A certificate based on recorded missions and attributed impact.','operator','recognition','admin_review','{}'),
 ('partner-opportunities','Partner opportunity access','Receive curated partner, internship, event and industry opportunities when matching inventory exists.','operator','career','inventory_dependent','{"guaranteed":false}'),
 ('campus-leadership','Campus Lead track','Mentor ambassadors and coordinate verified campus initiatives.','campus-lead','leadership','admin_review','{}'),
 ('leadership-reference','Leadership reference eligibility','Eligible ambassadors may request a reference grounded in verified Providia activity.','campus-lead','career','admin_review','{}'),
 ('regional-leadership','Regional Lead track','Coordinate proven playbooks across multiple communities.','regional-lead','leadership','admin_review','{}')
on conflict (reward_key) do update set name=excluded.name,description=excluded.description,unlock_level=excluded.unlock_level,reward_kind=excluded.reward_kind,fulfillment=excluded.fulfillment,active=true,metadata=excluded.metadata;

alter table public.ambassadors add column if not exists level_override text references public.ambassador_levels(level_key);
alter table public.ambassadors add column if not exists onboarding_completed_at timestamptz;
alter table public.ambassadors add column if not exists last_program_activity_at timestamptz;
alter table public.ambassadors add column if not exists earnings_unlocked_at timestamptz;

create table if not exists public.ambassador_reward_grants (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references public.ambassadors(id) on delete cascade,
  reward_key text not null references public.ambassador_reward_catalog(reward_key),
  status text not null default 'available' check (status in ('available','claimed','fulfilled','revoked')),
  granted_at timestamptz not null default now(), claimed_at timestamptz, fulfilled_at timestamptz,
  granted_by text not null default 'system', note text,
  unique(ambassador_id,reward_key)
);
create index if not exists ambassador_reward_grants_ambassador_idx on public.ambassador_reward_grants(ambassador_id,status);

create table if not exists public.ambassador_approval_invites (
  ambassador_id uuid primary key references public.ambassadors(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  recipient text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed','opened','accepted')),
  idempotency_key text not null unique,
  sent_at timestamptz, last_error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists ambassador_approval_invites_status_idx on public.ambassador_approval_invites(status,created_at);

alter table public.ambassador_levels enable row level security;
alter table public.ambassador_reward_catalog enable row level security;
alter table public.ambassador_reward_grants enable row level security;
alter table public.ambassador_approval_invites enable row level security;
revoke all on public.ambassador_levels, public.ambassador_reward_catalog, public.ambassador_reward_grants, public.ambassador_approval_invites from anon, authenticated, public;
grant select,insert,update,delete on public.ambassador_levels, public.ambassador_reward_catalog, public.ambassador_reward_grants, public.ambassador_approval_invites to service_role;

create or replace function public.ambassador_program_profile(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path=public,auth,pg_temp as $$
declare
 a public.ambassadors%rowtype;
 v_qau integer:=0; v_signups integer:=0; v_plus integer:=0; v_missions integer:=0; v_points integer:=0;
 v_level public.ambassador_levels%rowtype; v_next public.ambassador_levels%rowtype;
 v_rewards jsonb:='[]'::jsonb; v_missions_json jsonb:='[]'::jsonb;
 v_earnings bigint:=0; v_held bigint:=0;
begin
 select * into a from public.ambassadors where user_id=p_user;
 if not found then return jsonb_build_object('applied',false); end if;
 select count(*)::int,(count(*) filter(where ra.status='activated'))::int into v_signups,v_qau from public.referral_attributions ra where ra.ambassador_id=a.id and ra.status in ('pending','activated');
 select coalesce(sum(m.attributed_plus),0)::int,count(*) filter(where m.status='completed')::int,coalesce(sum(case when m.status='completed' then t.points else 0 end),0)::int into v_plus,v_missions,v_points from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=a.id;
 select * into v_level from public.ambassador_levels l where l.active and (a.level_override=l.level_key or a.level_override is null) and (a.level_override is not null or (v_qau>=l.min_qualified_activations and v_missions>=l.min_completed_missions and v_plus>=l.min_plus_conversions)) order by case when a.level_override=l.level_key then 0 else 1 end,l.rank desc limit 1;
 if v_level.level_key is null then select * into v_level from public.ambassador_levels where level_key='starter'; end if;
 select * into v_next from public.ambassador_levels where active and rank>v_level.rank order by rank limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('key',r.reward_key,'name',r.name,'description',r.description,'kind',r.reward_kind,'fulfillment',r.fulfillment,'unlocked',l.rank<=v_level.rank,'unlockLevel',r.unlock_level,'metadata',r.metadata) order by l.rank,r.reward_key),'[]'::jsonb) into v_rewards from public.ambassador_reward_catalog r join public.ambassador_levels l on l.level_key=r.unlock_level where r.active;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'key',t.mission_key,'name',t.name,'description',t.description,'objective',t.objective,'metric',t.target_metric,'target',m.target_value,'actual',m.actual_value,'points',t.points,'status',m.status,'dueAt',m.due_at,'signups',m.attributed_signups,'activations',m.attributed_activations,'plus',m.attributed_plus) order by case m.status when 'assigned' then 0 when 'in_progress' then 1 else 2 end,m.assigned_at),'[]'::jsonb) into v_missions_json from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=a.id;
 select coalesce(sum(cl.amount_minor) filter(where cl.state='paid'),0),coalesce(sum(cl.amount_minor) filter(where cl.state in ('held','approved')),0) into v_earnings,v_held from public.commission_ledger cl where cl.partner_kind='ambassador' and cl.partner_id=a.id::text;
 return jsonb_build_object('applied',true,'id',a.id,'status',a.status,'institution',a.institution,'country',a.country,'currentLevel',jsonb_build_object('key',v_level.level_key,'name',v_level.name,'rank',v_level.rank,'tagline',v_level.tagline,'earningsEnabled',v_level.earnings_enabled,'leadershipEnabled',v_level.leadership_enabled,'benefits',v_level.benefits),'nextLevel',case when v_next.level_key is null then null else jsonb_build_object('key',v_next.level_key,'name',v_next.name,'rank',v_next.rank,'qauRequired',v_next.min_qualified_activations,'missionsRequired',v_next.min_completed_missions,'plusRequired',v_next.min_plus_conversions) end,'impact',jsonb_build_object('signups',v_signups,'qualifiedActivations',v_qau,'plus',v_plus,'completedMissions',v_missions,'points',v_points),'earnings',jsonb_build_object('eligible',v_level.earnings_enabled,'paidMinor',v_earnings,'pendingMinor',v_held,'currency','NGN'),'missions',v_missions_json,'rewards',v_rewards,'onboarding',jsonb_build_object('completedAt',a.onboarding_completed_at,'activatedAt',a.activated_at),'lastActivityAt',coalesce(a.last_program_activity_at,a.activated_at,a.applied_at));
end $$;

create or replace function public.ambassador_program_admin_snapshot()
returns jsonb language sql stable security definer set search_path=public,auth,pg_temp as $$
with rows as (
 select a.id,a.user_id,a.status,a.institution,a.country,a.applied_at,a.activated_at,coalesce(p.full_name,'') name,coalesce(u.email,'') email,public.ambassador_program_profile(a.user_id) program
 from public.ambassadors a left join public.profiles p on p.id=a.user_id left join auth.users u on u.id=a.user_id
), campuses as (
 select institution,count(*) ambassadors,count(*) filter(where status='active') active,sum(coalesce((program#>>'{impact,signups}')::int,0)) signups,sum(coalesce((program#>>'{impact,qualifiedActivations}')::int,0)) qualified_activations,sum(coalesce((program#>>'{impact,plus}')::int,0)) plus,sum(coalesce((program#>>'{impact,completedMissions}')::int,0)) missions from rows group by institution
)
select jsonb_build_object('summary',jsonb_build_object('applications',(select count(*) from rows),'approved',(select count(*) from rows where status in ('approved','active','paused')),'active',(select count(*) from rows where status='active'),'qualifiedActivations',(select coalesce(sum((program#>>'{impact,qualifiedActivations}')::int),0) from rows),'plus',(select coalesce(sum((program#>>'{impact,plus}')::int),0) from rows)),'ambassadors',coalesce((select jsonb_agg(jsonb_build_object('id',id,'userId',user_id,'name',name,'email',email,'institution',institution,'country',country,'status',status,'appliedAt',applied_at,'activatedAt',activated_at,'program',program) order by coalesce((program#>>'{impact,qualifiedActivations}')::int,0) desc,applied_at) from rows),'[]'::jsonb),'campuses',coalesce((select jsonb_agg(jsonb_build_object('institution',institution,'ambassadors',ambassadors,'active',active,'signups',signups,'qualifiedActivations',qualified_activations,'plus',plus,'missions',missions) order by qualified_activations desc,plus desc) from campuses),'[]'::jsonb)) $$;

create or replace function public.ambassador_assign_onboarding(p_ambassador uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r record; n int:=0;
begin
 for r in select id,default_target from public.ambassador_mission_templates where status='active' and mission_key in ('opportunity-roundup','readiness-workshop','onboard-50') order by case mission_key when 'opportunity-roundup' then 1 when 'readiness-workshop' then 2 else 3 end loop
  insert into public.ambassador_missions(ambassador_id,template_id,due_at,target_value,status) values(p_ambassador,r.id,now()+interval '30 days',r.default_target,'assigned') on conflict do nothing; n:=n+1;
 end loop;
 return jsonb_build_object('assigned',n);
end $$;

create or replace function public.ambassador_transition(p_id uuid,p_to text,p_actor text,p_note text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a public.ambassadors%rowtype; v_from text; v_campaign text; v_link jsonb:=null;
begin
 if nullif(btrim(p_actor),'') is null then raise exception 'partners:actor_required' using errcode='P0001'; end if;
 select * into a from public.ambassadors where id=p_id for update;
 if not found then raise exception 'partners:not_found' using errcode='P0001'; end if;
 v_from:=a.status;
 if p_to not in ('applied','approved','active','paused','rejected') then raise exception 'partners:invalid_status' using errcode='P0001'; end if;
 if p_to='active' then select slug into v_campaign from public.ambassador_campaigns where status='live' and (starts_on is null or starts_on<=current_date) and (ends_on is null or ends_on>=current_date) order by case when slug='ambassador-evergreen' then 0 else 1 end,starts_on desc nulls last,created_at asc limit 1; if v_campaign is null then raise exception 'partners:campaign_not_live' using errcode='P0001'; end if; end if;
 update public.ambassadors set status=p_to,decided_by=case when p_to in('approved','rejected') then p_actor else decided_by end,decided_at=case when p_to in('approved','rejected') then now() else decided_at end,activated_at=case when p_to='active' then coalesce(activated_at,now()) else activated_at end,paused_at=case when p_to='paused' then now() when p_to='active' then null else paused_at end,note=coalesce(nullif(left(btrim(coalesce(p_note,'')),500),''),note),last_program_activity_at=now(),updated_at=now() where id=p_id;
 insert into public.ambassador_status_log(ambassador_id,from_status,to_status,actor,note) values(p_id,v_from,p_to,p_actor,left(p_note,500));
 if p_to='approved' and v_from is distinct from 'approved' then perform public.ambassador_assign_onboarding(p_id); end if;
 if p_to='active' then v_link:=public.ambassador_link_create(a.user_id,v_campaign,'campus'); end if;
 return jsonb_build_object('ambassadorId',p_id,'userId',a.user_id,'from',v_from,'status',p_to,'campaign',v_campaign,'referral',v_link);
end $$;

revoke execute on function public.ambassador_program_admin_snapshot() from public,anon,authenticated;
revoke execute on function public.ambassador_program_profile(uuid) from public,anon,authenticated;
revoke execute on function public.ambassador_assign_onboarding(uuid) from public,anon,authenticated;
grant execute on function public.ambassador_program_admin_snapshot(),public.ambassador_program_profile(uuid),public.ambassador_assign_onboarding(uuid) to service_role;
