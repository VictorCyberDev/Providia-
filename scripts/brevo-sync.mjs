/**
 * Providia/Brevo: explicit operator-controlled contact sync.
 * Dry run by default; this imports contacts only and never calls send/campaign endpoints.
 * APPLY=1 requires an explicitly consented, email-verified user and a dedicated list
 * whose automations the operator has verified are disabled.
 * Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */
import {createClient} from '@supabase/supabase-js';
const env=process.env;
for(const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY']) if(!env[key]) throw Error('Missing '+key);
const apply=env.APPLY==='1', batch=Number(env.BATCH_NUMBER||1), size=Number(env.BATCH_SIZE||100);
if(!Number.isInteger(batch)||batch<1||!Number.isInteger(size)||size<1||size>100) throw Error('Invalid batch configuration');
if(apply&&(!env.BREVO_API_KEY||!/^\d+$/.test(env.BREVO_LIST_ID||'')||!env.BREVO_LIST_NAME||env.BREVO_AUTOMATIONS_DISABLED!=='1')) throw Error('APPLY requires BREVO_API_KEY, numeric BREVO_LIST_ID, exact BREVO_LIST_NAME, and BREVO_AUTOMATIONS_DISABLED=1');
const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const users=[];
for(let page=1;;page++){const {data,error}=await db.auth.admin.listUsers({page,perPage:500});if(error)throw error;users.push(...data.users);if(data.users.length<500)break;}
async function all(table,columns){const rows=[];for(let offset=0;;offset+=500){const {data,error}=await db.from(table).select(columns).order('user_id',{ascending:true}).range(offset,offset+499);if(error)throw error;rows.push(...data);if(data.length<500)break;}return rows;}
const states=new Map((await all('user_state','user_id,state')).map(r=>[r.user_id,r.state||{}]));
const optouts=new Set((await all('email_optouts','user_id,kind')).filter(r=>r.kind!=='resubscribed').map(r=>r.user_id));
const seen=new Set();
const eligible=users.filter(u=>{
 const email=u.email?.trim().toLowerCase();
 if(!email||seen.has(email)||optouts.has(u.id)||u.banned_until||!u.email_confirmed_at)return false;
 const state=states.get(u.id)||{};
 const digest=state.consents?.digest;
 // Missing/false is not consent. Only a recorded positive opt-in with version and timestamp qualifies.
 if(digest?.on!==true||!digest?.version||!digest?.since)return false;
 if(digest?.explicitOptOut===true||digest?.unsubscribed===true||state.emailUnsubscribed===true)return false;
 seen.add(email);return true;
}).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||a.id.localeCompare(b.id));
const selected=eligible.slice((batch-1)*size,batch*size);
const summary={mode:apply?'APPLY':'DRY_RUN',users:users.length,eligible:eligible.length,batch,size,selected:selected.length,created:0,updated:0,suppressed:0,failed:0};
async function brevo(path,method,body){
 const response=await fetch('https://api.brevo.com/v3'+path,{method,headers:{'api-key':env.BREVO_API_KEY,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
 const raw=await response.text();let json={};try{json=JSON.parse(raw)}catch{}
 return {ok:response.ok,status:response.status,data:json};
}
if(apply){
 // Never mutate a global list: caller must supply a dedicated list for this batch.
 const list=await brevo('/contacts/lists/'+env.BREVO_LIST_ID,'GET');
 if(!list.ok)throw Error('Brevo list validation failed: '+list.status);
 if(String(list.data.name||'')!==env.BREVO_LIST_NAME)throw Error('Brevo list name does not match BREVO_LIST_NAME');
 if(!selected.length)throw Error('Empty batch');
 for(const u of selected){
  const p=states.get(u.id)?.profile||{};
  const fullName=String(p.fullName||u.user_metadata?.full_name||u.user_metadata?.name||'').trim();
  const firstName=String(p.firstName||fullName.split(/\s+/)[0]||'Student').slice(0,80);
  const email=u.email.trim().toLowerCase();
  // Read existing suppression first. Do not reactivate blacklisted contacts.
  const existing=await brevo('/contacts/'+encodeURIComponent(email),'GET');
  if(existing.ok&&(existing.data.emailBlacklisted===true||existing.data.listUnsubscribed?.includes(Number(env.BREVO_LIST_ID)))){summary.suppressed++;continue;}
  if(!existing.ok&&existing.status!==404){summary.failed++;console.error('Contact lookup error',u.id,existing.status);continue;}
  const payload={email,attributes:{FIRSTNAME:firstName},listIds:[Number(env.BREVO_LIST_ID)],updateEnabled:true};
  const result=await brevo('/contacts','POST',payload);
  if(result.ok){if(existing.ok)summary.updated++;else summary.created++;}
  else{summary.failed++;console.error('Contact import error',u.id,result.status,result.data.code||'');}
 }
}
console.log(JSON.stringify(summary,null,2));
if(summary.failed)process.exitCode=1;
