import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
assert.ok(dir);
mkdirSync(dir,{recursive:true});

const sources={
 provider:'https://www.femibewajifoundation.org/programs/undergraduate',
 status:'https://femibewajifoundation.org/programs',
 application:'https://www.femibewajifoundation.org/apply',
 corroboration:'https://scholarsworld.ng/femi-bewaji-undergraduate-scholarship/',
};
const observations=[], failures=[], pages={};
const old=replay?JSON.parse(readFileSync(dir+'/review.json','utf8')):null;
for(const [id,sourceUrl] of Object.entries(sources)){
 const file=id+'.html';
 let request, bytes;
 if(replay) {
   request=old.observations.find(x=>x.id===id);
   if(!request){const failure=old.failures.find(x=>x.id===id); assert.ok(failure); failures.push(failure);continue;}
   bytes=readFileSync(dir+'/'+file);
 } else {
   try {
     const response=await fetch(sourceUrl,{signal:AbortSignal.timeout(18000),redirect:'error'});
     assert.equal(response.url,sourceUrl);
     assert.equal(response.status,200);
     assert.match(response.headers.get('content-type')??'', /^text\/html/i);
     bytes=Buffer.from(await response.arrayBuffer());
     assert.ok(bytes.length < 3_000_000);
     request={sourceUrl,finalUrl:response.url,checkedAtUtc:new Date().toISOString(),httpStatus:response.status,captureKind:'response-html',contentType:response.headers.get('content-type')};
     writeFileSync(dir+'/'+file,bytes);
   } catch(error) {
     const reason=error instanceof Error ? error.message.slice(0,160) : 'fetch failed';
     failures.push({id,sourceUrl,reason}); console.log(id,'capture unavailable:',reason); continue;
   }
 }
 const receipt=buildReceipt(request,bytes);
 console.log(id,receipt.outcome,receipt.reason??'',bytes.length);
 assert.ok(receipt.outcome==='needs_fact_review'||receipt.reason==='insufficient extracted content; do not infer official approval');
 assert.match(receipt.artifactByteSha256,/^[0-9a-f]{64}$/);
 if(receipt.outcome==='needs_fact_review') assert.match(receipt.collectorTextSha256,/^[0-9a-f]{64}$/);
 else assert.equal(receipt.collectorTextSha256,null);
 if(replay) for(const key of ['artifactByteSha256','collectorTextSha256']) assert.equal(receipt[key],request[key]);
 observations.push({id,file,...receipt});
 pages[id]=decode(bytes.toString('utf8').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ');
}


for (const id of ['provider','status','application']) assert.ok(pages[id], 'missing required official source: '+id);
for (const re of [/8 January 2027/i,/350[,. ]?000/i,/public universit/i,/fresh students do not qualify/i,/3\.0 (?:on a|\/) ?4\.0/i,/compulsory fees/i,/two academic sessions/i]) assert.match(pages.provider,re);
assert.match(pages.status,/Open.{0,30}Cohort 1/i);
assert.match(pages.status,/Opening soon.{0,30}Osun State/i);
for (const re of [/Personal information.{0,30}0%/i,/Does it cost anything to apply/i,/never ask you to pay a fee/i,/completed at least one academic session/i]) assert.match(pages.application,re);
const blank=readFileSync(dir+'/application.html','utf8').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ');
assert.match(blank,/<input\b/i);
assert.match(blank,/>Continue</i);
if(pages.corroboration) assert.match(pages.corroboration,/January 8,?\s*2027|8 January 2027/i);
const packet={
 checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),
 approved:false,published:false,routeOpen:true,
 officialUrl:sources.provider,applicationUrl:sources.application,
 deadlineDate:'2027-01-08',deadlineHour:null,openingDay:null,
 fee:'free per Foundation application FAQ',firstYearEligible:false,
 corroborationArchived:!!pages.corroboration,
 applicantAccess:'anonymous first section, no form completion, no submission',
 tier:'tuition and compulsory fees only, up to NGN 350000 annually, two sessions subject to renewal',
 observations,failures};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
