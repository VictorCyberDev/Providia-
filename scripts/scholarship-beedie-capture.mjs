import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
assert.ok(dir);
mkdirSync(dir,{recursive:true});
const sources={
 provider:'https://beedieluminaries.ca/shine-scholarship/',
 application:'https://beedieluminaries.smapply.io/prog/shine_for_grade_12_students/',
 independent:'https://sd43.bc.ca/centennial/finances-awards',
 timezone:'https://archive.news.gov.bc.ca/releases/news_releases_2024-2028/2026AG0013-000209.htm',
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
const articleScope=(p,re)=>p?.match(re)?.[0] ?? '';
assert.ok(pages.provider&&pages.application,'missing provider or exact programme route');
const p=pages.provider,f=pages.application;
for(const marker of [/Soaring Higher IN Education/i,/44,000/i,/22,000/i,/protected person/i,/British Columbia/i,/Grade 12/i,/75\s*%/i,/financial adversity/i,/letter of reference/i,/December 14th at 1:00\s*PM\s*\(PCT\)/i]) assert.match(p,marker);
for(const marker of [/SHINE For Grade 12 Students/i,/2 Nov 2026 01:00\s*PM\s*\(PCT\)/i,/14 Dec 2026 01:00\s*PM\s*\(PCT\)/i,/new PCT time zone/i]) assert.match(f,marker);
assert.match(readFileSync(dir+'/application.html','utf8'), /\/prog\/282192\/apply\//i);
if(pages.independent) {
 const segment=articleScope(pages.independent,/Applications for Cohort 2027 are now OPEN![\s\S]{0,950}/i);
 for(const marker of [/December 14th at 1:00\s*PM\s*\(PCT\)/i,/SHINE Scholarship/i,/22k for 2 years,?\s*|22k for 2 years of study/i,/44k for four years/i]) assert.match(segment,marker);
}
if(pages.timezone) for(const marker of [/March 8, 2026/i,/seven hours behind.{0,90}UTC.?7/i]) assert.match(pages.timezone,marker);
const packet={checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),approved:false,published:false,
 officialUrl:sources.provider,applicationUrl:sources.application,routeOpen:true,applicationAccess:'login-required; no form submission',
 opensPacific:'2026-11-02T13:00:00-07:00',deadlinePacific:'2026-12-14T13:00:00-07:00',deadlineUtc:'2026-12-14T20:00:00Z',
 timezoneEvidenceUrl:sources.timezone,timeZoneRawArchived:!!pages.timezone,
 feeEvidence:'not-stated',independentRawArchived:!!pages.independent,independentUrl:sources.independent,
 funding:'Up to C$44,000 for four-year degree or C$22,000 for two-year diploma/certificate',
 eligibility:'BC Grade 12 residents; Canadian citizen, permanent resident or protected person; minimum 75% in most recently completed school year, financial adversity, plan for full-time eligible postsecondary study, school reference.',
 caveat:'The exact portal explicitly sets the new PCT (British Columbia UTC−7 year-round), not old PST or a generic list display. Apply leads to login; no sign-in or forms viewed past programme landing. Fee not stated. Keep in review regardless of archive completeness; no approval.',
 observations,failures};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');