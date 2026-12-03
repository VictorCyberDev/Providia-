import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {decode,htmlToText,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2], replay=process.argv.includes('--replay');
mkdirSync(dir,{recursive:true});
const sources={
 programme:'https://lsgnt-cdt.ac.uk/apply/',
 ucl:'https://www.ucl.ac.uk/mathematical-physical-sciences/news/2026/nov/london-school-geometry-and-number-theory-lsgnt-admissions-2026',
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
   assert.match(response.headers.get('content-type')??'', /^text\/html/i);
   bytes=Buffer.from(await response.arrayBuffer());
   assert.ok(bytes.length < 3_000_000);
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

const p=supplementaryBody.programme, u=supplementaryBody.ucl;
for(const marker of [
 /(?:01|1)\s+November\s+2026:\s+Admissions portal opens/i,
 /31\s+December\s+2026:\s+Deadline for application submissions\s+23:59\s+London time/i,
 /03\s+January\s+2027:\s+Deadline for submission of references/i,
 /there are no application fees/i, /Both are required/i, /24,522/,
 /Full fees/i, /four-year degree/i, /Confirm email address/i, /Begin application/i,
 /does not provide funding for visa fees and NHS surcharges/i,
 ]) assert.match(p,marker);
for(const marker of [/9 fully funded studentships/i,/Home and Oversea students/i,
 /September 2027 intake/i,/midnight at the end of 31 December 2026/i]) assert.match(u,marker);
const packet={checkedDayUtc:observations[0].checkedAtUtc.slice(0,10),approved:false,published:false,
 officialUrl:sources.programme,applicationUrl:sources.programme, routeOpen:true,
 deadlineLondon:'2026-12-31T23:59:00+00:00',opensLocalDate:'2026-11-01',
 refereeDeadlineLocalDate:'2027-01-03',
 partnerInstitutionDeadline:true, partnerWording:'UCL describes the deadline as midnight at the end of Dec 31. Use the earlier, explicitly minute-precise official application portal cutoff at 23:59 London. UCL is a consortium partner, not an external independent institution.',
 funding:'Nine funded places per UCL; four years of tuition and stipend. Year one £24,522; later values are estimates. Visa and NHS fees are excluded.',
 fee:'No programme application fee.',
 eligibility:'Home and overseas, including EU. At least four years of mathematics or closely related study by September 2027; consult English conditions.',
 caveat:'Archive contains only blank application landing page and dated UCL admissions news. EDI form is mandatory; no applicant email, application or reference sent. No publication approval.',
 observations};
if(replay) assert.deepEqual(packet,old); else writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
