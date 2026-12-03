import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
assert.ok(dir);
mkdirSync(dir,{recursive:true});
const sources={provider:'https://www.strikegroup.ca/scholarships/',application:'https://www.surveymonkey.com/r/BR3DRQW',independent:'https://ucn.ca/award/strike-group-women-in-energy-scholarship/'};
const observations=[], failures=[], pages={};
const old=replay?JSON.parse(readFileSync(dir+'/review.json','utf8')):null;
for(const [id,sourceUrl] of Object.entries(sources)){
 const file=id+'.html';
 let request, bytes;
 if(replay) {
   request=old.observations.find(x=>x.id===id);
   if(!request){failures.push(old.failures.find(x=>x.id===id));continue;}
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
assert.ok(pages.provider&&pages.application,'missing validated provider or blank application');
const p=pages.provider,f=pages.application;
for(const marker of [/Women in Energy Scholarship/i,/\$2,000.{0,70}tuition/i,/If you are Female/i]) assert.match(p,marker);
assert.match(readFileSync(dir+'/provider.html','utf8'), /(?:www\.)?surveymonkey\.com\/r\/BR3DRQW/i);
for(const marker of [/Women in Energy Scholarship.{1,110}October 1\s*[-–—]\s*December 31 at 11:59\s*pm MST/i,/full[ -]time post-secondary/i,/Western Canada/i,/Proof of enrollment/i,/Your Full Name/i]) assert.match(f,marker);
if(pages.independent) for(const marker of [/Strike Group Women in Energy Scholarship/i,/December 31,? 2026/i,/\$2,000/i]) assert.match(pages.independent,marker);
const packet={checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),approved:false,published:false,
 officialUrl:sources.provider,applicationUrl:sources.application,routeOpen:true,deadlineMountain:'2026-12-31T23:59:00-07:00',
 opensLocalDate:'2026-10-01',feeEvidence:'not-stated',independentRawArchived:!!pages.independent,independentUrl:sources.independent,
 funding:'C$2,000 toward tuition',eligibility:'Women studying full time in relevant post-secondary or trades education in Western Canada; Western Canada residency and proof of enrolment required.',
 caveat:'Provider and blank form may be held by the production collector extractor: supplement with raw HTML only, without claiming collector hashes. No fee stated in checked provider material; do not promise free. No verification beyond anonymous blank page; no fields entered. Indexed UCN confirms cycle date and amount, not exact clock. Keep in review regardless of archive completeness; no approval.',
 observations,failures};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');