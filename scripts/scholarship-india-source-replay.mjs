import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
assert.ok(dir);
mkdirSync(dir,{recursive:true});

const sources={
 hdfc:'https://www.parivartanecss.com/',
 hdfcUg:'https://forms.buddy4study.com/application/HDFC64/instruction',
 hdfcPg:'https://forms.buddy4study.com/application/HDFC65/instruction',
 wsp:'https://ffe.org/ffe-wsp-scholarship-program/',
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



assert.ok(pages.hdfc,'missing current intake instructions');
for (const re of [/15(?:th)?\s*December\s*2026/i,/Indian nationals only/i,/55\s*%/i,/2\.5\s*lakh/i,/2026\s*[-–]\s*27/i,/INR\s*75[,. ]?000/i,/Login to Buddy4Study/i]) assert.match(pages.hdfc,re);
const rawHdfc=readFileSync(dir+'/hdfc.html','utf8');
assert.match(rawHdfc,/forms\.buddy4study\.com\/application\/HDFC64/i);
assert.match(rawHdfc,/forms\.buddy4study\.com\/application\/HDFC65/i);

assert.ok(pages.wsp,'missing WSP operator programme');
for (const re of [/first.year applicants/i,/Indian citizens/i,/Government colleges/i,/4[,. ]?00[,. ]?000|4\s*lakh/i,/2026\s*[-–]\s*27/i]) assert.match(pages.wsp,re);
const rawWsp=readFileSync(dir+'/wsp.html','utf8');
assert.match(rawWsp,/ffe\.my\.site\.com\/prelimApplication/i);
const packet={
 approval:false,published:false,checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),
 hdfc:{close:'2026-12-15',hour:null,openingDay:null,applicationFeeEvidence:'not stated',
   instructionsArchive:{undergraduate:!!pages.hdfcUg,postgraduate:!!pages.hdfcPg},
   caveat:'Programme category sections and dated application routes override stale 2025 FAQ and page title. Portal requires authentication; no sign-in or submission.'},
 wsp:{close:'2026-12-31',hour:null,openingDay:null,applicationFeeEvidence:'not stated',
   cutoffSource:'WSP India public sponsor notice, cross-checked with dated independent coverage outside CI; no claim that FFE operator archive states cutoff.',
   cutoffSourceArchive:false,
   caveat:'Official FFE programme links to a JS Salesforce form. Normal anonymous browser evidence is separate; raw application rendering not asserted here. No input or submission.'},
 observations,failures};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
