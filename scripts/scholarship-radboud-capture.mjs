import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {htmlToText,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
mkdirSync(dir,{recursive:true});
const base='https://www.ru.nl';
const sources={
 award:base+'/en/education/scholarships/radboud-scholarship-programme',
 dutch:base+'/opleidingen/studiebeurzen/radboud-scholarship-programme',
 admissions:base+'/en/education/application-and-admission/application-procedure-masters/masters-international-previous-education',
 fee:base+'/en/education/application-and-admission/application-fee-for-non-dutch-prior-education',
 eligibleProgramme:base+'/en/education/masters/science-in-society/admission-and-application',
};
const observations=[], pages={};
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
 assert.equal(receipt.outcome,'needs_fact_review',JSON.stringify(receipt));
 assert.match(receipt.artifactByteSha256,/^[0-9a-f]{64}$/);
 assert.match(receipt.collectorTextSha256,/^[0-9a-f]{64}$/);
 if(replay) for(const key of ['artifactByteSha256','collectorTextSha256']) assert.equal(receipt[key],request[key]);
 observations.push({id,file,...receipt});
 pages[id]=htmlToText(bytes.toString('utf8'),40000).replace(/\s+/g,' ');
}
assert.match(pages.award,/31 January 2027\s+23:59 CET/i);
assert.match(pages.award,/14 February 2027\s+23:59 CET/i);
assert.match(pages.award,/2,771.{0,20}amount to be confirmed/i);
assert.match(pages.award,/non-EU\/non-EEA passport/i);
assert.match(pages.award,/Erasmus Mundus Master/i);
assert.match(pages.award,/handling fee/i);
assert.match(pages.eligibleProgramme,/Applications open from\s+01 October 2026/i);
assert.match(pages.eligibleProgramme,/Application deadline with scholarship\s+31 January 2027/i);
assert.match(pages.admissions,/Studielink/i);
assert.match(pages.admissions,/receive an email with personal login details for OSIRIS/i);
assert.match(pages.fee,/100 euros/i);
assert.match(pages.fee,/February 2027.{0,100}75 euros/i);
assert.match(pages.dutch,/31 januari 2027\s+23:59 CET/i);
assert.match(pages.dutch,/14 februari 2027\s+23:59 CET/i);
const packet={checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),approved:false,published:false,
 officialUrl:sources.award,applicationUrl:sources.admissions, routeQualification:'Start in Studielink and wait for personal OSIRIS link, then opt in; no direct form access attempted.',
 deadlineAmsterdam:'2027-01-31T23:59:00+01:00', completionDeadlineAmsterdam:'2027-02-14T23:59:00+01:00',
 opensLocalDate:'2026-10-01',sameProviderCorroboration:true,independentPublisherDeadline:false,
 funding:'Partial. Reduced tuition figure €2,771 is provisional; official visa, permit and applicable insurance costs covered, but living costs are not.',
 fee:'Non-refundable 100 EUR admission fee applies to previous international education unless officially exempt. Do not generalize the 75 EUR February 2027 policy to September admission.',
 eligibility:'Non-EU/non-EEA passport, not eligible for lower EU/EEA tuition, prior degree outside the Netherlands, full-time admission to eligible English-taught Master starting September 2027; programme and prior Dutch education exclusions apply.',
 callMirrorCaveat:'The Dutch university page corroborates both cutoffs but is the same publisher; it may contain stale notification-year wording. Do not promise a notification date or fixed award count.',
 observations};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
