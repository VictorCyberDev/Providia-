import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {decode,htmlToText,buildReceipt} from './scholarship-capture-manifest.mjs';
const dir=process.argv[2];
mkdirSync(dir,{recursive:true});
const base='https://www.fondation-hadamard.fr';
const stem='/en/our-programs/transversal-programs/graduate-program/';
const sources={
 call:base+stem+'apply-for-a-sophie-germain-scholarship/',
 terms:base+stem,
 form:base+'/fr/forms/sophie-germain-master-scholarships-v1/',
 notice:'https://fondation-hadamard.fr/fr/articles/category/appels-a-projet-et-a-candidature/?page=1',
 french:base+'/fr/programmes/les-programmes-transverses/le-programme-gradue/candidater-a-une-bourse-sophie-germain/',
};
const observations=[];
const pages={};
for(const [id,sourceUrl] of Object.entries(sources)){
 const response=await fetch(sourceUrl,{signal:AbortSignal.timeout(14000),redirect:'follow'});
 assert.equal(response.url,sourceUrl);
 assert.equal(response.status,200);
 const bytes=Buffer.from(await response.arrayBuffer());
 const file=id+'.html';
 const checkedAtUtc=new Date().toISOString();
 const receipt=buildReceipt({sourceUrl,finalUrl:response.url,checkedAtUtc,httpStatus:response.status,captureKind:'response-html',contentType:response.headers.get('content-type')},bytes);
 console.log(id,receipt.outcome,receipt.reason??'',bytes.length,receipt.readableCharacters??null);
 const supplementalTransport = ['form','notice'].includes(id) && receipt.reason?.startsWith('insufficient extracted content');
 assert.ok(receipt.outcome==='needs_fact_review'||supplementalTransport, id+': '+JSON.stringify(receipt));
 if(supplementalTransport) {
   receipt.artifactByteSha256=createHash('sha256').update(bytes).digest('hex');
   receipt.outcome='review_only';
   receipt.hashScope='archived decoded response HTML for exact supplemental source; collector normalization omits pertinent source segment, no collector content seal';
 }
 writeFileSync(dir+'/'+file,bytes);
 observations.push({id,file,...receipt});
 pages[id]=htmlToText(bytes.toString('utf8'),20000).replace(/\s+/g,' ');
 if(id==='form'||id==='notice'){
  const raw=bytes.toString('utf8');
  if(id==='form') assert.match(raw,/<form\b/i);
  pages[id]=decode(raw.replace(/<(script|style|option)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ');
 }
}
for(const id of ['call']){
 assert.match(pages[id],/January\s*24,\s*2027 at 11:59pm \(Paris time\)/i);
 assert.match(pages[id],/referees must submit their letter on January\s*31,\s*2027/i);
 assert.match(pages[id],/opening:\s*October\s*21,\s*2026/i);
 assert.match(pages[id],/outside\s+the Paris-Saclay perimeter/i);
 assert.match(pages[id],/M1 or M2/i);
}
assert.match(pages.french,/24 janvier 2027/i);
assert.match(pages.notice,/Sophie Germain 2027 V1.{0,370}Date limite de candidature\s*:\s*24 janvier 2027/i);
assert.match(pages.terms,/11,000 net per year/i);
assert.match(pages.terms,/allowance of up to €2,000/i);
assert.match(pages.form,/Sophie Germain Master Scholarships V1/i);
assert.match(pages.form,/Current academic position in 2026-2027/i);
assert.match(pages.form,/Choice of Master program/i);
assert.match(pages.form,/Recommendation letter Referee 1/i);
const packet={
 checkedDayUtc:new Date().toISOString().slice(0,10), approved:false,published:false,
 applicationUrl:sources.form, officialUrl:sources.call, deadlineParis:'2027-01-24T23:59:00+01:00',
 refereeDeadlineLocalDate:'2027-01-31', opensLocalDate:'2026-10-21',
 deadlineQualification:'confirmed direct scholarship deadline', distinctOfficialNotice:true,
 independentPublisherDeadline:false, proofCaveat:'Funder separately published a French call and a dated notice. Host mirror displayed by search has the same funder authorship and direct HTTPS failed ERR_TLS_CERT_ALTNAME_INVALID; no TLS downgrade, mirror archive or independent publisher claim.',
 fee:'No separate scholarship fee stated on reviewed sources; do not claim admission is free.',
 funding:'€11,000 net per year, a registration contribution, and up to €2,000 country-dependent travel/visa contribution for eligible first-time international students. Housing offer restricted to Orsay and Evry; other excellence scholarships cannot be combined.',
 eligibility:'Wave 1 applicants from outside the Paris-Saclay perimeter entering an eligible Mathematics and Applications M1 or M2 research track at Université Paris-Saclay or Institut Polytechnique de Paris; parallel master admission application required.',
 observations,
};
writeFileSync(dir+'/review.json',JSON.stringify(packet,null,2)+'\n');
console.log(JSON.stringify(packet));
