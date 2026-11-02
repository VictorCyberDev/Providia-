-- Progressive ambassador mission engine.
-- One primary mission at a time. Verified completion unlocks the next mission.
-- Quantitative acquisition missions are verified from tracked referral outcomes;
-- evidence-based leadership missions require submission and admin verification.

create unique index if not exists ambassador_missions_ambassador_template_uidx
  on public.ambassador_missions(ambassador_id, template_id);

insert into public.ambassador_mission_templates
  (mission_key,name,description,objective,target_metric,default_target,points,status,metadata)
values
('first-3-qualified','Activate your first 3 students','Learn a concise opportunity pitch, share your personal ambassador link with a small trusted group, and help 3 students reach qualified activation. You build outreach confidence while proving that you can create real student value.','qualified activation','qualified_activations',3,40,'active','{"sequence":1,"level":"starter","due_days":7,"auto_metric":"qualified_activations","skill":"outreach and value communication","personal_value":"Practice a repeatable 30-second opportunity pitch and learn what makes students act.","why_providia":"Creates the first verified users from the ambassador channel.","evidence":"Automatically verified from qualified referral activations.","unlock_preview":"Campus Opportunity Roundup"}'::jsonb),
('opportunity-roundup','Publish a campus opportunity roundup','Curate a short, genuinely useful roundup of verified opportunities for your campus and distribute it through channels you already understand. Reach 10 cumulative qualified activations. You practice content curation and audience insight while students get immediate value.','distribution and activation','qualified_activations',10,60,'active','{"sequence":2,"level":"starter","due_days":10,"auto_metric":"qualified_activations","skill":"content curation and distribution","personal_value":"Create a portfolio-ready example of useful community content and learn which channels convert.","why_providia":"Builds word-of-mouth acquisition around verified opportunities.","evidence":"Automatically verified when cumulative qualified activations reach 10.","unlock_preview":"Discovery Session"}'::jsonb),
('discovery-night','Lead a Scholarship Discovery Session','Run a small online or in-person session showing students how to find, save and prepare for opportunities with Providia. Reach 20 cumulative qualified activations. You build facilitation and public-speaking experience instead of merely forwarding links.','community education','qualified_activations',20,90,'active','{"sequence":3,"level":"builder","due_days":14,"auto_metric":"qualified_activations","skill":"facilitation and public speaking","personal_value":"Gain a concrete event you can describe on your CV or LinkedIn with measurable attendance impact.","why_providia":"Turns awareness into product activation through peer education.","evidence":"Automatically verified when cumulative qualified activations reach 20; event evidence may be added for your record.","unlock_preview":"Readiness Workshop"}'::jsonb),
('readiness-workshop','Run a readiness workshop','Teach students one practical application skill—eligibility checking, CV readiness, application planning or scholarship preparation—using Providia. Reach 30 cumulative qualified activations.','learning-led activation','qualified_activations',30,110,'active','{"sequence":4,"level":"builder","due_days":14,"auto_metric":"qualified_activations","skill":"teaching and workshop delivery","personal_value":"Build teaching, presentation and professional communication evidence while mastering Providia tools.","why_providia":"Drives deeper product use rather than shallow signups.","evidence":"Automatically verified when cumulative qualified activations reach 30; workshop evidence can strengthen your impact record.","unlock_preview":"First Plus Outcome"}'::jsonb),
('first-plus-outcome','Create your first Plus outcome','Help at least one genuinely suitable user understand the additional value of Providia Plus and record one attributable Plus conversion. Do not pressure or misrepresent the product: the skill is consultative selling based on fit.','quality monetization','plus_conversions',1,130,'active','{"sequence":5,"level":"builder","due_days":21,"skill":"consultative selling and product positioning","personal_value":"Learn ethical sales discovery—matching a paid product to a real user need instead of pushing a purchase.","why_providia":"Connects ambassador acquisition to sustainable revenue.","evidence":"Verified from attributable Plus outcome or admin-reviewed payment attribution.","unlock_preview":"50 Qualified Students"}'::jsonb),
('qualified-50','Build a 50-student qualified community','Scale what worked in your first missions until 50 students have reached qualified activation. Document the two channels or messages that produced the strongest response so you learn to operate from evidence.','repeatable acquisition','qualified_activations',50,150,'active','{"sequence":6,"level":"operator","due_days":21,"auto_metric":"qualified_activations","skill":"growth experimentation and channel analysis","personal_value":"Learn to compare acquisition channels and turn intuition into an evidence-backed growth playbook.","why_providia":"Creates a repeatable campus acquisition engine.","evidence":"Automatically verified when cumulative qualified activations reach 50.","unlock_preview":"Campus Partnerships"}'::jsonb),
('club-partnerships','Secure 2 campus distribution partners','Build relationships with two credible student clubs, departments, associations, communities or societies that agree to distribute useful Providia opportunities or co-host an activation.','partnership development','club_partnerships',2,170,'active','{"sequence":7,"level":"operator","due_days":21,"skill":"partnership development and stakeholder management","personal_value":"Practice real partnership outreach, negotiation and follow-up with organizations on your campus.","why_providia":"Creates durable distribution beyond one ambassador personal network.","evidence":"Submit partner names plus a link, screenshot, message or event evidence; admin verification is required.","unlock_preview":"Two Plus Outcomes"}'::jsonb),
('plus-2','Reach 2 attributable Plus outcomes','Apply what you learned about user needs and product positioning until you have two cumulative attributable Plus outcomes. Quality matters more than aggressive selling.','quality monetization','plus_conversions',2,190,'active','{"sequence":8,"level":"operator","due_days":30,"skill":"conversion analysis and ethical sales","personal_value":"Build proof that you can move users from interest to paid value while protecting trust.","why_providia":"Improves the ambassador channel revenue efficiency.","evidence":"Verified from attributable Plus outcomes or admin-reviewed payment attribution.","unlock_preview":"75 Qualified Students"}'::jsonb),
('qualified-75','Reach 75 qualified activations','Grow your campus footprint to 75 qualified activations using the channels, events and partnerships you have already proven. At this point you should be operating a system, not improvising every week.','campus growth','qualified_activations',75,220,'active','{"sequence":9,"level":"operator","due_days":30,"auto_metric":"qualified_activations","skill":"operating cadence and growth systems","personal_value":"Demonstrate sustained ownership of a measurable campus growth target.","why_providia":"Establishes a meaningful campus user base and qualifies strong ambassadors for leadership.","evidence":"Automatically verified when cumulative qualified activations reach 75.","unlock_preview":"Institutional Introduction"}'::jsonb),
('career-office-intro','Create one institutional introduction','Earn a warm introduction or meeting with a career office, faculty leader, student affairs team, scholarship office or other relevant institutional stakeholder. The goal is not to close a deal yourself; it is to create a credible opening.','institutional pipeline','qualified_introductions',1,240,'active','{"sequence":10,"level":"campus-lead","due_days":30,"skill":"executive communication and institutional outreach","personal_value":"Practice concise professional outreach and learn how institutional decision-makers evaluate student products.","why_providia":"Creates institutional distribution and partnership pipeline.","evidence":"Submit the stakeholder, context and proof of the introduction; admin verification is required.","unlock_preview":"100 Qualified Students"}'::jsonb),
('qualified-100','Build a 100-student campus footprint','Cross 100 cumulative qualified activations while maintaining useful, permission-based outreach. Then write a short note on the single tactic you would keep if you had to rebuild from zero.','campus growth','qualified_activations',100,260,'active','{"sequence":11,"level":"campus-lead","due_days":30,"auto_metric":"qualified_activations","skill":"prioritization and scalable execution","personal_value":"Build a quantified leadership result and learn to identify the highest-leverage tactic in your system.","why_providia":"Creates a defensible campus growth foothold.","evidence":"Automatically verified when cumulative qualified activations reach 100.","unlock_preview":"Mentor New Ambassadors"}'::jsonb),
('mentor-two','Mentor 2 newer ambassadors','Help two newer ambassadors understand the product, their first mission and how to create qualified—not spammy—growth. Your success is measured by whether they can operate independently afterwards.','leadership development','ambassadors_mentored',2,280,'active','{"sequence":12,"level":"campus-lead","due_days":30,"skill":"coaching, delegation and leadership","personal_value":"Gain direct people-development experience and evidence that you can multiply performance through others.","why_providia":"Improves ambassador activation and reduces central onboarding workload.","evidence":"Submit the ambassadors mentored and what you helped them accomplish; admin verification is required.","unlock_preview":"Five Plus Outcomes"}'::jsonb),
('plus-5','Reach 5 attributable Plus outcomes','Use consultative, permission-based selling to reach five cumulative attributable Plus outcomes. At this stage the goal is to prove you can grow revenue without sacrificing trust or user fit.','quality monetization','plus_conversions',5,310,'active','{"sequence":13,"level":"campus-lead","due_days":30,"skill":"revenue ownership and ethical conversion","personal_value":"Build evidence that you can own both growth and revenue outcomes while protecting customer trust.","why_providia":"Raises ambassador-channel revenue contribution toward the 2,000 Plus target.","evidence":"Verified from attributable Plus outcomes or admin-reviewed payment attribution.","unlock_preview":"Replicate Your Playbook"}'::jsonb),
('second-campus-playbook','Replicate your playbook in another community','Use your proven campus playbook to help a second department, school, nearby institution or distinct student community launch a Providia activation. Capture what transferred and what had to change.','market replication','communities_launched',1,320,'active','{"sequence":14,"level":"regional-lead","due_days":45,"skill":"market expansion and playbook adaptation","personal_value":"Practice expanding a system into a new market instead of only succeeding in familiar territory.","why_providia":"Tests whether campus growth can replicate across markets.","evidence":"Submit the new community, activity and proof of activation; admin verification is required.","unlock_preview":"200 Qualified Students"}'::jsonb),
('qualified-200','Reach 200 qualified activations','Cross 200 cumulative qualified activations across your network while protecting quality. Your task is to show that your system still works at larger scale.','regional growth','qualified_activations',200,360,'active','{"sequence":15,"level":"regional-lead","due_days":45,"auto_metric":"qualified_activations","skill":"scaling and quality control","personal_value":"Own a result large enough to become a serious leadership case study on your CV or portfolio.","why_providia":"Directly advances large-scale acquisition toward the 60-day growth target.","evidence":"Automatically verified when cumulative qualified activations reach 200.","unlock_preview":"Publish Your Growth Playbook"}'::jsonb),
('publish-playbook','Publish your ambassador growth playbook','Turn your experience into a concise playbook another ambassador could use: audience, winning message, channel, event format, partnership approach, mistakes, conversion lessons and next experiment.','knowledge multiplication','playbook_verified',1,400,'active','{"sequence":16,"level":"regional-lead","due_days":30,"skill":"strategic writing and knowledge management","personal_value":"Leave with a professional case study demonstrating growth, leadership, experimentation and community impact.","why_providia":"Converts field learning into reusable institutional knowledge for the whole ambassador network.","evidence":"Submit the playbook document or link; admin verification is required.","unlock_preview":"Ongoing strategic initiatives and partner opportunities"}'::jsonb)
on conflict (mission_key) do update set name=excluded.name,description=excluded.description,objective=excluded.objective,target_metric=excluded.target_metric,default_target=excluded.default_target,points=excluded.points,status='active',metadata=excluded.metadata;

update public.ambassador_mission_templates set metadata=metadata||'{"track":"optional","personal_value":"Practice institution-facing outreach and stakeholder communication."}'::jsonb where mission_key='onboard-50';

create or replace function public.ambassador_assign_next_mission(p_ambassador uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_next public.ambassador_mission_templates%rowtype; v_seq integer:=0; v_due integer:=14; v_id uuid;
begin
  if not exists(select 1 from public.ambassadors where id=p_ambassador and status in ('approved','active','paused')) then return jsonb_build_object('assigned',false,'reason','ambassador_not_eligible'); end if;
  if exists(select 1 from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=p_ambassador and m.status in ('assigned','in_progress','submitted') and coalesce((t.metadata->>'sequence')::int,0)>0) then return jsonb_build_object('assigned',false,'reason','open_mission_exists'); end if;
  select coalesce(max((t.metadata->>'sequence')::int),0) into v_seq from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=p_ambassador and m.status='verified' and t.metadata?'sequence';
  select * into v_next from public.ambassador_mission_templates t where t.status='active' and t.metadata?'sequence' and (t.metadata->>'sequence')::int>v_seq and not exists(select 1 from public.ambassador_missions m where m.ambassador_id=p_ambassador and m.template_id=t.id) order by (t.metadata->>'sequence')::int limit 1;
  if v_next.id is null then return jsonb_build_object('assigned',false,'reason','curriculum_complete'); end if;
  v_due:=coalesce((v_next.metadata->>'due_days')::int,14);
  insert into public.ambassador_missions(ambassador_id,template_id,due_at,target_value,status,evidence) values(p_ambassador,v_next.id,now()+make_interval(days=>v_due),v_next.default_target,'assigned',jsonb_build_object('assignment','progressive_engine','sequence',(v_next.metadata->>'sequence')::int)) returning id into v_id;
  update public.ambassadors set last_program_activity_at=now(),updated_at=now() where id=p_ambassador;
  return jsonb_build_object('assigned',true,'missionId',v_id,'missionKey',v_next.mission_key,'sequence',(v_next.metadata->>'sequence')::int);
end $$;

create or replace function public.ambassador_sync_auto_missions(p_ambassador uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_qau integer:=0; v_signups integer:=0; v_changed integer:=0; r record; v_actual numeric;
begin
  select count(*)::int,count(*) filter(where status='activated')::int into v_signups,v_qau from public.referral_attributions where ambassador_id=p_ambassador and status in ('pending','activated');
  loop
    select m.id,m.target_value,t.metadata,t.mission_key into r from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=p_ambassador and m.status in ('assigned','in_progress') and t.metadata->>'auto_metric' in ('qualified_activations','qualified_signups') order by (t.metadata->>'sequence')::int limit 1;
    exit when not found;
    v_actual:=case r.metadata->>'auto_metric' when 'qualified_activations' then v_qau when 'qualified_signups' then v_signups else 0 end;
    exit when v_actual<r.target_value;
    update public.ambassador_missions set status='verified',actual_value=v_actual,completed_at=now(),evidence=coalesce(evidence,'{}'::jsonb)||jsonb_build_object('verification','system','metric',r.metadata->>'auto_metric','verifiedAt',now()) where id=r.id;
    v_changed:=v_changed+1;
  end loop;
  return jsonb_build_object('verified',v_changed,'qualifiedActivations',v_qau,'qualifiedSignups',v_signups);
end $$;

create or replace function public.ambassador_mission_unlock_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.status='verified' and old.status is distinct from 'verified' then
    new.completed_at:=coalesce(new.completed_at,now()); new.actual_value:=greatest(coalesce(new.actual_value,0),new.target_value);
    update public.ambassadors set onboarding_completed_at=coalesce(onboarding_completed_at,now()),last_program_activity_at=now(),updated_at=now() where id=new.ambassador_id;
  end if;
  return new;
end $$;
create or replace function public.ambassador_mission_after_verify_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$ begin if new.status='verified' and old.status is distinct from 'verified' then perform public.ambassador_assign_next_mission(new.ambassador_id); end if; return null; end $$;
create or replace function public.ambassador_referral_progress_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$ begin if new.ambassador_id is not null then perform public.ambassador_sync_auto_missions(new.ambassador_id); end if; return null; end $$;

drop trigger if exists ambassador_mission_before_verify on public.ambassador_missions;
create trigger ambassador_mission_before_verify before update of status on public.ambassador_missions for each row execute function public.ambassador_mission_unlock_trigger();
drop trigger if exists ambassador_mission_after_verify on public.ambassador_missions;
create trigger ambassador_mission_after_verify after update of status on public.ambassador_missions for each row execute function public.ambassador_mission_after_verify_trigger();
drop trigger if exists ambassador_referral_progress on public.referral_attributions;
create trigger ambassador_referral_progress after insert or update of status on public.referral_attributions for each row execute function public.ambassador_referral_progress_trigger();

create or replace function public.ambassador_assign_onboarding(p_ambassador uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$ begin return public.ambassador_assign_next_mission(p_ambassador); end $$;

create or replace function public.ambassador_mission_submit(p_user uuid,p_mission uuid,p_evidence jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_ambassador uuid; v_status text; v_auto_metric text; v_evidence jsonb:=coalesce(p_evidence,'{}'::jsonb);
begin
  select id into v_ambassador from public.ambassadors where user_id=p_user and status in ('approved','active','paused');
  if v_ambassador is null then raise exception 'partners:not_found' using errcode='P0001'; end if;
  if jsonb_typeof(v_evidence)<>'object' then raise exception 'partners:bad_evidence' using errcode='P0001'; end if;
  select m.status,t.metadata->>'auto_metric' into v_status,v_auto_metric from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.id=p_mission and m.ambassador_id=v_ambassador for update of m;
  if v_status is null then raise exception 'partners:not_found' using errcode='P0001'; end if;
  if v_auto_metric is not null or v_status not in ('assigned','in_progress','rejected') then raise exception 'partners:bad_transition' using errcode='P0001'; end if;
  update public.ambassador_missions set status='submitted',evidence=coalesce(evidence,'{}'::jsonb)||v_evidence||jsonb_build_object('submittedAt',now()),actual_value=greatest(actual_value,0) where id=p_mission;
  update public.ambassadors set last_program_activity_at=now(),updated_at=now() where id=v_ambassador;
  return jsonb_build_object('ok',true,'missionId',p_mission,'status','submitted');
end $$;

create or replace function public.ambassador_mission_review(p_mission uuid,p_decision text,p_actor text,p_note text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_ambassador uuid; v_status text;
begin
  if nullif(btrim(coalesce(p_actor,'')),'') is null then raise exception 'partners:actor_required' using errcode='P0001'; end if;
  if p_decision not in ('verified','rejected') then raise exception 'partners:bad_decision' using errcode='P0001'; end if;
  select ambassador_id,status into v_ambassador,v_status from public.ambassador_missions where id=p_mission for update;
  if v_ambassador is null then raise exception 'partners:not_found' using errcode='P0001'; end if;
  if v_status<>'submitted' then raise exception 'partners:bad_transition' using errcode='P0001'; end if;
  update public.ambassador_missions set status=p_decision,evidence=coalesce(evidence,'{}'::jsonb)||jsonb_build_object('reviewedAt',now(),'reviewedBy',p_actor,'reviewNote',coalesce(left(p_note,500),'')) where id=p_mission;
  return jsonb_build_object('ok',true,'missionId',p_mission,'status',p_decision,'ambassadorId',v_ambassador);
end $$;

revoke all on function public.ambassador_assign_next_mission(uuid) from public,anon,authenticated;
revoke all on function public.ambassador_sync_auto_missions(uuid) from public,anon,authenticated;
revoke all on function public.ambassador_assign_onboarding(uuid) from public,anon,authenticated;
revoke all on function public.ambassador_mission_submit(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.ambassador_mission_review(uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.ambassador_mission_unlock_trigger() from public,anon,authenticated;
revoke all on function public.ambassador_mission_after_verify_trigger() from public,anon,authenticated;
revoke all on function public.ambassador_referral_progress_trigger() from public,anon,authenticated;
grant execute on function public.ambassador_assign_next_mission(uuid) to service_role;
grant execute on function public.ambassador_sync_auto_missions(uuid) to service_role;
grant execute on function public.ambassador_assign_onboarding(uuid) to service_role;
grant execute on function public.ambassador_mission_submit(uuid,uuid,jsonb) to service_role;
grant execute on function public.ambassador_mission_review(uuid,text,text,text) to service_role;

-- Existing profile RPC is replaced to use canonical verified mission status and expose mission coaching metadata.
create or replace function public.ambassador_program_profile(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path=public,auth,pg_temp as $$
declare
 a public.ambassadors%rowtype; v_qau integer:=0; v_signups integer:=0; v_plus integer:=0; v_missions integer:=0; v_points integer:=0;
 v_level public.ambassador_levels%rowtype; v_next public.ambassador_levels%rowtype; v_rewards jsonb:='[]'::jsonb; v_missions_json jsonb:='[]'::jsonb; v_earnings bigint:=0; v_held bigint:=0;
begin
 select * into a from public.ambassadors where user_id=p_user; if not found then return jsonb_build_object('applied',false); end if;
 select count(*)::int,count(*) filter(where ra.status='activated')::int into v_signups,v_qau from public.referral_attributions ra where ra.ambassador_id=a.id and ra.status in ('pending','activated');
 select greatest(coalesce(max(m.attributed_plus),0),coalesce(max(case when t.target_metric='plus_conversions' and m.status='verified' then m.actual_value else 0 end),0))::int,count(*) filter(where m.status='verified')::int,coalesce(sum(case when m.status='verified' then t.points else 0 end),0)::int into v_plus,v_missions,v_points from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=a.id;
 select * into v_level from public.ambassador_levels l where l.active and (a.level_override=l.level_key or a.level_override is null) and (a.level_override is not null or (v_qau>=l.min_qualified_activations and v_missions>=l.min_completed_missions and v_plus>=l.min_plus_conversions)) order by case when a.level_override=l.level_key then 0 else 1 end,l.rank desc limit 1;
 if v_level.level_key is null then select * into v_level from public.ambassador_levels where level_key='starter'; end if;
 select * into v_next from public.ambassador_levels where active and rank>v_level.rank order by rank limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('key',r.reward_key,'name',r.name,'description',r.description,'kind',r.reward_kind,'fulfillment',r.fulfillment,'unlocked',l.rank<=v_level.rank,'unlockLevel',r.unlock_level,'metadata',r.metadata) order by l.rank,r.reward_key),'[]'::jsonb) into v_rewards from public.ambassador_reward_catalog r join public.ambassador_levels l on l.level_key=r.unlock_level where r.active;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'key',t.mission_key,'name',t.name,'description',t.description,'objective',t.objective,'metric',t.target_metric,'target',m.target_value,'actual',m.actual_value,'points',t.points,'status',m.status,'dueAt',m.due_at,'signups',m.attributed_signups,'activations',m.attributed_activations,'plus',m.attributed_plus,'sequence',coalesce((t.metadata->>'sequence')::int,0),'skill',t.metadata->>'skill','personalValue',t.metadata->>'personal_value','evidenceRequirement',t.metadata->>'evidence','unlockPreview',t.metadata->>'unlock_preview') order by case m.status when 'assigned' then 0 when 'in_progress' then 1 when 'submitted' then 2 when 'verified' then 3 else 4 end,coalesce((t.metadata->>'sequence')::int,999),m.assigned_at),'[]'::jsonb) into v_missions_json from public.ambassador_missions m join public.ambassador_mission_templates t on t.id=m.template_id where m.ambassador_id=a.id;
 select coalesce(sum(cl.amount_minor) filter(where cl.state='paid'),0),coalesce(sum(cl.amount_minor) filter(where cl.state in ('held','approved')),0) into v_earnings,v_held from public.commission_ledger cl where cl.partner_kind='ambassador' and cl.partner_id=a.id::text;
 return jsonb_build_object('applied',true,'id',a.id,'status',a.status,'institution',a.institution,'country',a.country,'currentLevel',jsonb_build_object('key',v_level.level_key,'name',v_level.name,'rank',v_level.rank,'tagline',v_level.tagline,'earningsEnabled',v_level.earnings_enabled,'leadershipEnabled',v_level.leadership_enabled,'benefits',v_level.benefits),'nextLevel',case when v_next.level_key is null then null else jsonb_build_object('key',v_next.level_key,'name',v_next.name,'rank',v_next.rank,'qauRequired',v_next.min_qualified_activations,'missionsRequired',v_next.min_completed_missions,'plusRequired',v_next.min_plus_conversions) end,'impact',jsonb_build_object('signups',v_signups,'qualifiedActivations',v_qau,'plus',v_plus,'completedMissions',v_missions,'points',v_points),'earnings',jsonb_build_object('eligible',v_level.earnings_enabled,'paidMinor',v_earnings,'pendingMinor',v_held,'currency','NGN'),'missions',v_missions_json,'rewards',v_rewards,'onboarding',jsonb_build_object('completedAt',a.onboarding_completed_at,'activatedAt',a.activated_at),'lastActivityAt',coalesce(a.last_program_activity_at,a.activated_at,a.applied_at));
end $$;
revoke all on function public.ambassador_program_profile(uuid) from public,anon,authenticated;
grant execute on function public.ambassador_program_profile(uuid) to service_role;

do $$ declare r record; begin for r in select id from public.ambassadors where status in ('approved','active','paused') loop perform public.ambassador_assign_next_mission(r.id); perform public.ambassador_sync_auto_missions(r.id); end loop; end $$;
