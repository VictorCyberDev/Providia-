import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,htmlToText,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
mkdirSync(dir,{recursive:true});
const base='https://www.ualberta.ca/en/admissions';
const sources={
 hub:'https://alberta.academicworks.ca/',
 os:'https://alberta.academicworks.ca/opportunities/27268',
 ml:'https://alberta.academicworks.ca/opportunities/27281',
};
const observations=[], pages={}, supplementaryBody={};
const old=replay?JSON.parse(readFileSync(dir+'/review.json','utf8')):null;
for(const [id,sourceUrl] of Object.entries(sources)){
 const file=id+'.html';
 let request, bytes;
 if(replay) {
   request=old.observations.find(x=>x.id===id);
   bytes=readFileSync(dir+'/'+file);
 } else {
   const response=await fetch(sourceUrl,{signal:AbortSignal.timeout(18000),redirect:'follow'});
   assert.equal(response.url,sourceUrl);
   assert.equal(response.status,200);
   bytes=Buffer.from(await response.arrayBuffer());
   request={sourceUrl,finalUrl:response.url,checkedAtUtc:new Date().toISOString(),httpStatus:response.status,captureKind:'response-html',contentType:response.headers.get('content-type')};
   writeFileSync(dir+'/'+file,bytes);
 }
 const receipt=buildReceipt(request,bytes);
 console.log(id,receipt.outcome,receipt.reason??'',bytes.length);
 if(receipt.outcome!=='needs_fact_review') console.log('BODY STRUCTURE',bytes.toString('utf8').match(/<(?:main|article|h1|h2|h3)\b[^>]*>/gi)?.slice(0,12));
 assert.equal(receipt.outcome,'needs_fact_review',JSON.stringify(receipt));
 assert.match(receipt.artifactByteSha256,/^[0-9a-f]{64}$/);
 assert.match(receipt.collectorTextSha256,/^[0-9a-f]{64}$/);
 if(replay) for(const key of ['artifactByteSha256','collectorTextSha256']) assert.equal(receipt[key],request[key]);
 observations.push({id,file,...receipt});
 supplementaryBody[id]=decode(bytes.toString('utf8').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ');
 pages[id]=htmlToText(bytes.toString('utf8'),40000).replace(/\s+/g,' ');
}
assert.match(pages.hub,/General Application and the Entrance Scholarship Application/i);
assert.match(pages.hub,/CCID and password/i);
for(const id of ['os','ml']) {
 assert.match(pages[id],/President.s International Distinction Scholarship/i);
 assert.match(supplementaryBody[id],/study permit/i);
 assert.match(supplementaryBody[id],/first year of an undergraduate degree/i);
 assert.match(supplementaryBody[id],/minimum GPA of 2\.0 on a minimum 18 credits/i);
 assert.match(pages[id],/01\/10\/2027/i);
}
const packet={checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),approved:false,published:false,
 officialUrl:'https://www.ualberta.ca/en/admissions/tuition-and-scholarships/international-entrance-scholarships/index.html', rawArchiveScope:'Three official Awards Hub HTML bodies only. University admissions pages separately read through indexed source; direct HTTP from this runner returned 403. No hash claim for the admissions pages. Eligibility criteria are reviewed in the archived HTML body; collector text omits that header section.',applicationUrl:sources.hub, routeOpen:true,
 deadlineEdmonton:'2027-01-10T23:59:00-07:00',
 opensLocalDate:'2026-10-01',sameProviderCorroboration:true,independentPublisherDeadline:false,
 funding:'Up to CAD 120,000 payable over four years; renewal depends on maintaining a study permit, 2.0 GPA and 18 credits per autumn-to-spring academic period per current Awards Hub.',
 fee:'Admission prerequisite and account only; no application submitted, fee waiver not inferred.',
 eligibility:'First-time undergraduate with study permit, high academic standing and demonstrated leadership; admissions application leads to CCID used to submit awards forms.',
 caveat:'Awards Hub is provider-designated cross-domain evidence, not an independently authored external publisher. Both back-office subrecords share one programme and application route; do not count twice.',
 observations};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
