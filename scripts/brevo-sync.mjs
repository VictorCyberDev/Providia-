/**
 * Providia -> Brevo audience sync. Run only in trusted server environment.
 * DRY RUN by default. Never sends campaigns.
 * Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BREVO_API_KEY.
 * Optional APPLY=1, BATCH_NUMBER=1, BATCH_SIZE=100, BREVO_LIST_ID.
 */
import { createClient } from '@supabase/supabase-js';
const required = ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'];
for (const key of required) if (!process.env[key]) throw new Error('Missing '+key);
const apply = process.env.APPLY === '1';
if (apply && (!process.env.BREVO_API_KEY || !process.env.BREVO_LIST_ID)) throw new Error('APPLY requires BREVO_API_KEY and BREVO_LIST_ID');
const batchSize = Number(process.env.BATCH_SIZE || 100);
const batchNumber = Number(process.env.BATCH_NUMBER || 1);
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100 || !Number.isInteger(batchNumber) || batchNumber < 1) throw new Error('Invalid batch settings');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false}});
const users = [];
for (let page=1;;page++) {
 const {data,error}=await supabase.auth.admin.listUsers({page,perPage:1000});
 if(error) throw error;
 users.push(...data.users);
 if(data.users.length<1000) break;
}
const states = new Map();
for(let from=0;;from+=500) {
 const {data,error}=await supabase.from('user_state').select('user_id,state').range(from,from+499);
 if(error) throw error;
 for(const row of data) states.set(row.user_id,row.state);
 if(data.length<500) break;
}
const optouts = new Set();
for(let from=0;;from+=500) {
 const {data,error}=await supabase.from('email_optouts').select('*').range(from,from+499);
 if(error) throw error;
 for(const row of data) {
  if(row.email) optouts.add(String(row.email).toLowerCase());
  if(row.user_id) optouts.add(String(row.user_id));
 }
 if(data.length<500) break;
}
const eligible = users.filter(u => {
 const email=u.email?.trim().toLowerCase();
 const state=states.get(u.id)||{};
 const digest=state.consents?.digest;
 // Legacy false defaults are NOT interpreted as explicit unsubscribes.
 // Only explicit optouts, disabled users, and Brevo suppression block delivery.
 return email && !optouts.has(email) && !optouts.has(u.id) && !u.banned_until &&
   digest?.explicitOptOut !== true && digest?.unsubscribed === undefined;
}).sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
const selected=eligible.slice((batchNumber-1)*batchSize,batchNumber*batchSize);
const output={mode:apply?'APPLY':'DRY_RUN',totalUsers:users.length,eligible:eligible.length,batchNumber,batchSize,selected:selected.length,imported:0,skipped:0,failed:0};
if(apply) {
 for(const u of selected) {
  const p=states.get(u.id)?.profile||{};
  const fullName=(u.user_metadata?.full_name||u.user_metadata?.name||'').trim();
  const firstName=(p.firstName||fullName.split(/\\s+/)[0]||'Student').slice(0,80);
  const payload={email:u.email,attributes:{FIRSTNAME:firstName},listIds:[Number(process.env.BREVO_LIST_ID)],updateEnabled:true};
  // COUNTRY and LEVEL require existing Brevo attributes; add only after verified schema.
  const res=await fetch('https://api.brevo.com/v3/contacts',{method:'POST',headers:{'api-key':process.env.BREVO_API_KEY,'content-type':'application/json'},body:JSON.stringify(payload)});
  if(res.ok) output.imported++;
  else if(res.status===400 && /blacklist|unsubscrib/i.test(await res.text())) output.skipped++;
  else {output.failed++; console.error('Brevo import failed',res.status,'user_id',u.id);}
 }
}
console.log(JSON.stringify(output,null,2));
if(output.failed) process.exitCode=1;
