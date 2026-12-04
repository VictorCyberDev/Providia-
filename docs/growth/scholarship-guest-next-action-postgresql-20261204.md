# Scholarship guest next action: PostgreSQL semantics replay

Used the exact private [prospective SQL](https://github.com/VictorCyberDev/Providia-/blob/e501fc2396f0e6282ac5f3e715be94aeb5748721/docs/growth/scholarship-guest-next-action.sql) with only synthetic UTC bounds and route literals swapped in the harness. Prior validation adapted PostgreSQL epoch functions to SQLite. This direct replay used an in-memory PostgreSQL 19.0 WebAssembly engine via integrity-verified PGlite 0.6.1 ([official setup](https://pglite.dev/docs/)) and a deliberately minimal fixture table, including real timestamptz and unmodified extract/to_timestamp calls. No Supabase connection, PII, live data, deployed instrumentation or actual signup conversion.

All ten assertions passed: blank bounds and paths return no verified window; low volume and cells of one to four suppress all counts; successful reporting keeps provider and signup separate, classifies equal time as simultaneous, deduplicates cohorts and excludes wrong time/page/actions. Strict 30-minute boundary: 1 microsecond before can count, exactly at the cutoff does not. These observations prove PostgreSQL semantics on the fixture, not production schema performance, traffic or causal acquisition. Do not fill live bounds before verifying the consent-gated deployment.

<details><summary>Replay</summary>

Save the above exact source beside the harness and use the pinned temporary PGlite version. The synthetic candidate neither contains nor needs production credentials.

```js
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const source=readFileSync('scholarship-guest-next-action.sql','utf8');
const db=new PGlite();
const a='/opportunities/alpha', b='/opportunities/beta', signup='scholarship_signup_intent',provider='scholarship_official_click';
const row=(i,p,t,n=null)=>[String(i),p,n===null?'view':'event',n,t];
const views=Array.from({length:60},(_,i)=>row(i,a,10000));
const acts=[...Array.from({length:20},(_,i)=>row(i,a,10001,signup)),...Array.from({length:20},(_,i)=>row(i+20,a,10001,provider))];
const norm=o=>Object.values(o).map((v,i)=>i===0||v===null?v:Number(v));
async function result(v,e,{window=true,allow=true}={}){
 await db.exec('truncate public.analytics_events');
 for(const [session,path,kind,name,t] of [...v,...e])await db.query('insert into public.analytics_events values ($1,$2,$3,$4,to_timestamp($5::double precision))',[session,path,kind,name,t]);
 let q=source;
 if(window) q=q.replace('values (cast(null as bigint), cast(null as bigint))','values (10000::bigint, 15000::bigint)');
 if(allow) q=q.replace('values (cast(null as text))',"values ('/opportunities/alpha'), ('/opportunities/beta'), ('/opportunities/beta')");
 const actual=await db.query(q);
 assert.equal(actual.rows.length,1);
 return norm(actual.rows[0]);
}
const expected=['DIRECTIONAL_ONLY',60,20,20,0,20], unverified=['NO_VERIFIED_WINDOW',null,null,null,null,null], withheld=['NOT_REPORTABLE',null,null,null,null,null];
try{
 await db.exec('create table public.analytics_events(session_id text, path text, kind text, name text, at timestamptz)');
 const ver=await db.query('show server_version');
 console.log('Engine PostgreSQL '+ver.rows[0].server_version);
 assert.deepEqual(await result(views,acts),expected);
 assert.deepEqual(await result(views,acts,{window:false}),unverified);
 assert.deepEqual(await result(views,acts,{allow:false}),unverified);
 assert.deepEqual(await result(views.slice(0,49),acts),withheld);
 assert.deepEqual(await result(views,[row(0,a,10001,signup)]),withheld);
 const simultaneous=Array.from({length:5},(_,i)=>row(i+20,a,10001,signup));
 assert.deepEqual(await result(views,[...acts,...simultaneous]),['DIRECTIONAL_ONLY',60,20,15,5,20]);
 const noise=[row(0,a,10001,signup),row(2,b,10001,provider),row(40,a,9999,provider),row(41,a,10000,provider),row(42,a,11800,provider),row(43,a,15000,provider),row(80,a,13201),row(80,a,13202,provider),row(81,a,10500),row(81,b,10500),row(81,a,10600,provider),row(82,'/opportunities/other',10001)];
 assert.deepEqual(await result(views,[...acts,...noise]),expected);
 const repeat=[row(20,b,10002),row(20,b,10003,signup),row(20,a,10005,signup),row(0,a,10400)];
 assert.deepEqual(await result(views,[...acts,...repeat]),expected);
 assert.deepEqual(await result(views,[...acts,row(0,a,10000,provider)]),expected);
 const edges=Array.from({length:5},(_,i)=>row(i+40,a,11799.999999,provider));
 assert.deepEqual(await result(views,[...acts,...edges,row(45,a,11800,provider)]),['DIRECTIONAL_ONLY',60,20,25,0,15]);
 console.log('10 synthetic PostgreSQL WASM assertions passed, including the strict microsecond cutoff.');
} finally {await db.close();}
```
</details>
