import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
assert.ok(dir);
mkdirSync(dir,{recursive:true});

const sources={
 provider:'https://www.kcl.ac.uk/study/funding/funding-opportunities/arts-humanities-studentships',
 faculty:'https://www.kcl.ac.uk/news/kings-arts-humanities-phd-studentships-open-for-october-2027-entry',
 application:'https://apply.kcl.ac.uk/',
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

assert.ok(pages.provider,'missing published university offer');
for(const marker of [/Application status:\s*Open/i,/29 January 2027 17:00/i,/Application Deadline: Friday 29.{0,20}January 2027 5pm\s*\(GMT\)/i,/AHOPEN27/i,/13 fully funded studentships/i,/four fees.only studentships/i,/including international fees/i,/£23,805/i,/2026\/27/i,/secured their support/i,/without supervisor approval/i,/Monitoring Form/i]) assert.match(pages.provider,marker);
const sourceRaw=readFileSync(dir+'/provider.html','utf8');
assert.match(sourceRaw,/https?:\/\/apply\.kcl\.ac\.uk\/?/i);
assert.match(sourceRaw,/https?:\/\/qualtrics\.kcl\.ac\.uk\//i);
assert.match(sourceRaw,/https?:\/\/forms\.cloud\.microsoft\//i);
if(pages.faculty) for(const marker of [/October 2027/i,/13 (?:PhD )?fully funded/i,/four fees.only|four tuition.fee.only|4 fees.only|four fees only/i]) assert.match(pages.faculty,marker);
if(pages.application) assert.match(pages.application,/Login to King[’']s Apply/i);
const packet={checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),approved:false,published:false,
 officialUrl:sources.provider,applicationUrl:sources.application,facultyNoticeUrl:sources.faculty,
 routeOpen:true,applicationAccess:'login-required; no sign-in or application submission',
 facultyNoticeRawArchived:!!pages.faculty,applicationLandingArchived:!!pages.application,
 deadlineLondon:'2027-01-29T17:00:00+00:00',deadlineUtc:'2027-01-29T17:00:00Z',
 proposedSupervisorSupportRequiredBeforeSubmission:true, separatelyPublishedSupervisorCutoff:null,
 fullyFundedCount:13,tuitionOnlyCount:4,feeEvidence:'no separate scholarship fee stated; programme admissions fee not validated',
 funding:'13 full awards cover tuition including international fees and stipend. Published £23,805 is 2026/27 rate only; four fees-only awards have no stipend.',
 eligibility:'UK and international PhD applicants with a matching programme; at most 30% of awards to international candidates.',
 caveat:'Faculty notice is corroboration from the same university, not independent. Provider has a stale April 2026 outcome date inconsistent with this October 2027 entry; omitted from proposed facts. Before submitting contact and obtain consent of proposed supervisor; no separate earlier cutoff published. King’s Apply uses code AHOPEN27 plus separate studentship application and EDI monitoring form; no login or form submission. Hold without human approval.',
 observations,failures};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
