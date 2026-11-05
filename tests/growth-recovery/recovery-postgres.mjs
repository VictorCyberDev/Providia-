import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
process.on('uncaughtException',e=>{console.error(JSON.stringify({error:e.message,code:e.code}));process.exit(1);});
await db.exec('create role anon; create role authenticated; create role service_role;');
await db.exec(fs.readFileSync('tests/sql/recovery-schema-fixture.sql','utf8'));
// Local fixture omits only the unrelated pgcrypto-generated referral-code default.
await db.exec(fs.readFileSync('tests/sql/recovery-metrics-schema-fixture.sql','utf8').replace("default lower(substr(encode(gen_random_bytes(6), 'hex'::text), 1, 8))",''));
await db.exec('create schema auth; create table auth.users(id uuid); alter table growth_daily_metrics add unique(goal_id,snapshot_date);');
await db.exec('create table analytics_events(session_id text, at timestamptz default now(),kind text,path text);');
await db.exec(fs.readFileSync('supabase/migrations/20261105080134_growth_recovery_commissioning.sql','utf8'));
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const today=(await q("select (now() at time zone 'Africa/Lagos')::date::text d"))[0].d;
const claim=async owner=>(await q('select growth_recovery_claim($1,$2) r',[today,owner]))[0].r;
let checks=0;
const ok=(v,msg)=>{assert.ok(v,msg);checks++;};
async function rejected(fn,match){let caught=false;try{await fn();}catch(e){caught=match.test(e.message);}ok(caught,'expected rejection '+match);}
await db.exec("insert into growth_runs(run_key,kind,operator_label,steps_done,cursor,updated_at) values('daily.'||((now() at time zone 'Africa/Lagos')::date-1)::text,'daily','cron',array['sense'],jsonb_build_object('senseDate',((now() at time zone 'Africa/Lagos')::date-1)::text),now()-interval '1 hour')");
let a=await claim('worker-a-0001');const run=a.run_id;ok(a.claimed,'initial claim');
const b=await claim('worker-b-0002');ok(!b.claimed&&b.reason==='worker_active','exclusive lease');
ok((await claim('worker-a-0001')).run_id===run,'idempotent claim');
await rejected(()=>q('select growth_tracker_complete_run($1)',[run]),/incomplete_daily_run/);
const advance=async(step,owner='worker-a-0001')=>q('select growth_recovery_advance($1,$2,$3,$4) r',[run,owner,step,{}]);
await rejected(()=>advance('create'),/out_of_order/);
await advance('sense');await advance('score');
await rejected(()=>advance('decide'),/stage_evidence_missing/);
await q("insert into growth_decisions(run_id,kind,subject_type,summary,rationale) values($1,'other','other','Fixture decision','A decision grounded in the inspected production metrics and current-day objective gaps')",[run]);
await advance('decide');
await rejected(()=>advance('create'),/stage_evidence_missing/);
// Crash recovery keeps completed stages and fences the old worker.
await q("update growth_runs set cursor=jsonb_set(cursor,'{recovery,lease_until}',to_jsonb((now()-interval '1 minute')::text)) where id=$1",[run]);
ok((await claim('worker-b-0002')).claimed,'expired lease takeover');
await rejected(()=>advance('create'),/lease_lost/);
ok((await q('select steps_done from growth_runs where id=$1',[run]))[0].steps_done.length===3,'checkpoint survives interruption');
const fail=async(retry=true)=>(await q('select growth_recovery_failure($1,$2,$3,$4,$5) r',[run,'worker-b-0002','seo:africa','provider_timeout',retry]))[0].r;
ok((await fail()).state==='retryable_failure','transient failure');
await fail();ok((await fail()).state==='failed','bounded retry terminal failure');
ok((await q('select growth_recovery_failure($1,$2,$3,$4,$5) r',[run,'worker-b-0002','commercial','invalid_data',false]))[0].r.state==='blocked','permanent failure blocks operation');
// Populate supported local fixtures; no production IDs, contacts or user data.
await q("insert into opportunity_cycles(id,programme_id,cycle_key,legacy_slug,title,deadline,official_url) values('cycle:test','p','2026','test','Fixture',current_date+10,'https://official.example/test')");
await q("insert into opportunity_cycle_editorial_state(cycle_id,editorial_state,strict_verified,verified_at,verified_fact_keys) values('cycle:test','published',true,now(),array['status','opens_on','deadline','funding','eligibility','requirements','language_requirements','official_url','application_url'])");
await q("insert into opportunity_editorial_events(id,cycle_id,to_state,event_type,actor_type) values(1,'cycle:test','published','publication','editorial')");
const pub={http_status:200,verified_date:today,body_sha256:'a'.repeat(64),matches_source:true,public_url:'https://providia.app/opportunities/test',public_checked_at:new Date().toISOString()};
await q("insert into growth_run_artifacts(run_id,lane,artifact_type,artifact_id,status,metadata) values($1,'scholarship','opportunity','cycle:test','published',$2)",[run,pub]);
for(const region of ['africa','europe','americas']){
 const asset=(await q("insert into growth_content_assets(slug,kind,title,region,primary_keyword,search_intent,meta_title,meta_description,published_at,growth_run_id) values($1,'newsroom_item','Fixture',$2,'keyword','intent','title','description',now(),$3) returning id",['fixture-'+region,region,run]))[0].id;
 const ver=(await q("insert into growth_content_versions(asset_id,version,status,title,body,blocks) values($1,1,'published','Fixture','Fixture body','[{}]') returning id",[asset]))[0].id;
 await q("insert into growth_content_sources(version_id,source_type,ref,url) values($1,'official_url','https://official.example/test','https://official.example/test')",[ver]);
 await q("insert into growth_run_artifacts(run_id,lane,artifact_type,artifact_id,region,status,metadata) values($1,'seo','content_asset',$2,$3,'published',$4)",[run,asset,region,{...pub,verified_version_id:ver}]);
}
for(let i=0;i<6;i++){
 const ambassador=i===5;
 const p=(await q("insert into growth_prospects(prospect_type,name,organization,institution,role,source_urls,evidence,why_fit,contact_route,contact_source,draft_subject,draft_body,stage,dedupe_key,last_researched_at,growth_run_id,sponsored_seat_angle) values($1,$2,$3,'Fixture institution','Student leader',array['https://official.example'],repeat('evidence ',6),repeat('reason ',6),'https://official.example/contact','https://official.example/contact','Fixture subject',repeat('Personalised fixture draft ',10),'ready_for_review',$4,now(),$5,'Proposed sponsored pilot') returning id",[ambassador?'ambassador_prospect':'foundation','Fixture '+i,'Organisation '+i,'fixture-'+i,run]))[0].id;
 await q("insert into growth_run_artifacts(run_id,lane,artifact_type,artifact_id,status) values($1,$2,$3,$4,'ready_for_review')",[run,ambassador?'ambassador':'commercial',ambassador?'ambassador_prospect':'prospect',p]);
}
const exp=(await q("insert into growth_experiment_ledger(growth_run_id,ledger_key,title,hypothesis,status,primary_metric,started_at,result) values($1,'fixture-exp','Fixture','Early CTA assists preparation','running','tagged_signup_entries',now(),$2) returning id",[run,{baseline:{views:0,rate:null},measurement_query:'select count(*) from analytics_events',next_measurement_at:'2026-11-12T08:00:00+01:00',execution_verified:true,public_url:'https://providia.app/newsroom/test'}]))[0].id;
await q("insert into growth_run_artifacts(run_id,lane,artifact_type,artifact_id,status,metadata) values($1,'optimizer','experiment',$2,'measured',$3)",[run,exp,pub]);
let ledger=(await q('select growth_recovery_ledger($1) r',[run]))[0].r;ok(ledger.all_verified,'five-lane evidence qualifies');
await q("update growth_run_artifacts set metadata='{}' where lane='seo' and region='africa'");
ledger=(await q('select growth_recovery_ledger($1) r',[run]))[0].r;ok(!ledger.all_verified,'DB-only publication cannot complete');
await q("update growth_run_artifacts a set metadata=$1||jsonb_build_object('verified_version_id',v.id) from growth_content_versions v where v.asset_id::text=a.artifact_id and a.region='africa'",[pub]);
for(const step of ['create','distribute','learn','verify']) await advance(step,'worker-b-0002');
const before=(await q('select count(*) n from growth_run_artifacts'))[0].n;
await q("update growth_experiment_ledger set audience='{\"paths\":[\"/newsroom/test\"]}',started_at=now()-interval '1 hour' where growth_run_id=$1",[run]);
await q("insert into analytics_events(session_id,kind,path,at) values('fixture-session','view','/newsroom/test',now()-interval '2 minutes'),('fixture-session','view','/signup',now()-interval '1 minute')");
const measurement=(await q('select growth_recovery_measure($1) r',[run]))[0].r;
ok(measurement.guide_sessions===1&&measurement.signup_entry_sessions===1&&Number(measurement.signup_entry_rate)===1,'session-based conversion measurement works');
await q('select growth_tracker_complete_run($1)',[run]);
ok((await claim('worker-c-0003')).reason==='already_verified','repeat recovery stops after verified completion');
await q('select growth_tracker_complete_run($1)',[run]);
ok((await q('select count(*) n from growth_run_artifacts'))[0].n===before,'second recovery does not duplicate outputs');
await q("insert into auth.users select gen_random_uuid() from generate_series(1,10)");
await q("insert into growth_goals(slug,name,starts_on,ends_on,baseline_signups,baseline_plus,target_signups,target_plus,status) values('fixture','Fixture',current_date-3,current_date+56,9,3,12000,2000,'active')");
await q("insert into payments(user_id,provider,status,currency,paid_at,applied_at,starts_at,ends_at,amount_minor) values(gen_random_uuid(),'paystack','success','NGN',now()-interval '10 days',now()-interval '10 days',now()-interval '10 days',now()+interval '20 days',550000)");
await q("insert into profiles(plan,plus_source,plus_until) select 'plus','trial',now()+interval '3 days' from generate_series(1,4)");
await q("insert into profiles(plan,plus_source) values('plus','admin')");
const metrics=(await q('select growth_tracker_snapshot($1) r',[run]))[0].r;
ok(metrics.snapshot.total_plus===1&&metrics.snapshot.evidence.plus_access_profiles===5&&metrics.goal.baselinePlus===1,'paying subscriptions are separated from trial/admin access and historical baseline');
console.log(JSON.stringify({status:'PASS',checks,stages:['sense','score','decide','create','distribute','learn','verify'],tests:['exclusive lease','idempotency','interruption','lease takeover','stale-worker fencing','transient failure','permanent failure','bounded retries','evidence gates','all stages','DB-only rejection','second recovery no duplicates']},null,2));
await db.close();
