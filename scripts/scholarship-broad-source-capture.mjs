// Fixed official scholarship evidence capture. Public GET only. No account, submission, seal or deployment.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildReceipt, htmlToText } from "./scholarship-capture-manifest.mjs";

const sources={
  "kaustTimeline": "https://admissions.kaust.edu.sa/how-to-apply/admission-timelines",
  "kaustFunding": "https://admissions.kaust.edu.sa/fees-funding",
  "kaustFAQ": "https://admissions.kaust.edu.sa/info-and-contact/faqs",
  "kaustEligibility": "https://admissions.kaust.edu.sa/how-to-apply/entry-requirements",
  "kaustApply": "https://apply.kaust.edu.sa/apply/",
  "codasAdmission": "https://www.unite-codas-master.eu/admission.html",
  "codasScholarship": "https://www.unite-codas-master.eu/scholarship.html",
  "codasApply": "https://opintopolku.fi/hakemus/haku/1.2.246.562.29.00000000000000102618?lang=fi"
};
const out=resolve(process.argv[2]??"");
if (process.argv.length!==3 || !out.endsWith("/broad-scholarship-source-archive")) throw new Error("pass a dedicated archive path");

const normalize=(s)=>s.toLowerCase().replace(/\s+/g," ").replace(/(?<=\d),(?=\d{3}\b)/g,"").trim();
async function capture(id, url) {
  const seed={id,sourceUrl:url,finalUrl:null,httpStatus:null,checkedAtUtc:new Date().toISOString(),outcome:"hold"};
  try {
    const r=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(18_000),headers:{Accept:"*/*","User-Agent":"Mozilla/5.0 (compatible; ProvidiaSourceReview/1.0)"}});
    const checkedAtUtc=new Date().toISOString(),contentType=r.headers.get("content-type");
    const status={...seed, finalUrl:r.url,httpStatus:r.status,checkedAtUtc,contentType};
    if (r.status!==200 || r.url!==url || !/^text\/html(?:$|[ ;])/i.test(contentType??"")) return {receipt:{...status,reason:"exact official HTML transport did not return 200"}};
    // Bound memory and do not archive a response that exceeds the public capture limit.
    const parts=[];let size=0;
    for await(const chunk of r.body) {
      size+=chunk.length;
      if (size>2_000_000) throw Error("official response exceeds archive limit");
      parts.push(chunk);
    }
    const bytes=Buffer.concat(parts),body=bytes.toString("utf8");
    if (bytes.length<160) return {receipt:{...status,reason:"response too short to retain"}};
    const proof=buildReceipt({...status,captureKind:"response-html"},bytes);
    const archiveFile=id+".html",packet={...proof,id,archiveFile,bytes:bytes.length,
      artifactByteSha256:createHash("sha256").update(bytes).digest("hex")};
    return {receipt:packet,bytes,body,text:normalize(htmlToText(body,20000))};
  } catch(error) {
    return {receipt:{...seed,checkedAtUtc:new Date().toISOString(),reason:String(error.message).slice(0,150)}};
  }
}
const seen=Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([id,url])=>[id,await capture(id,url)])));
const read=(id)=>seen[id]?.text??"";
const body=(id)=>seen[id]?.body??"";
const matched=(id,pats)=>pats.every(p=>p.test(read(id)));
const collector=(id)=>Boolean(seen[id]?.receipt.collectorTextSha256);
const archived=(id)=>Boolean(seen[id]?.bytes);
const day=new Date().toISOString().slice(0,10);
const sameDay=(ids)=>ids.every(id=>seen[id]?.receipt.checkedAtUtc?.slice(0,10)===day);
const kaustIDs=["kaustTimeline","kaustFunding","kaustFAQ","kaustEligibility","kaustApply"];
const codasIDs=["codasAdmission","codasScholarship","codasApply"];
const checks={
  kaust:{
    currentTimeline:matched("kaustTimeline",[/fall 2027/,/28 september 2026/,/3 january 2027/,/round 2 application deadline/]),
    fellowshipTerms:matched("kaustFunding",[/bench fee/,/20000/,/25000/,/30000/,/relocation/]),
    feesAndAutoConsideration:matched("kaustFAQ",[/no cost to submit an application/,/no separate application for the kaust fellowship/]),
    eligibility:matched("kaustEligibility",[/bachelor(?:s|[’']s)? degree/,/3\.0/,/english language/]),
    portal:archived("kaustApply") && /fall 2027.{0,155}now open/.test(normalize(body("kaustApply").replace(/<[^>]*>/g," "))),
  },
  codas:{
    officialTermAndPrintedZone:matched("codasAdmission",[/1 december 2026/,/5 january 2027/,/12 january 2027/,/gmt\s*\+2/]),
    award:matched("codasScholarship",[/1400/,/24 months/,/8000/]),
    exactLink:body("codasAdmission").includes(new URL(sources.codasApply).pathname),
    portalTransport:archived("codasApply"),
    portalSelectedProgrammeVisible:/communications engineering and data science|communications and data science|codas/i.test(read("codasApply")),
  },
};
const kaustReady=sameDay(kaustIDs) && kaustIDs.every(archived) &&
  kaustIDs.slice(0,4).every(collector) && Object.values(checks.kaust).every(Boolean);
const codasTermsReady=sameDay(codasIDs) && codasIDs.every(archived) &&
  codasIDs.slice(0,2).every(collector) && checks.codas.officialTermAndPrintedZone &&
  checks.codas.award && checks.codas.exactLink;
const packet={recordedOnUtc:day,productionApproval:false,published:false,applicationSubmitted:false,
  observations:Object.values(seen).map(x=>x.receipt),checks,
  candidates:[
    {key:"kaust/graduate-fellowship/fall-2027-r2",status:kaustReady?"archive_ready_for_fact_review":"hold_incomplete_capture",
      officialUrl:sources.kaustTimeline,applicationUrl:sources.kaustApply,
      opensOn:"2026-09-28",closesOn:"2027-01-03",providerCutoffHour:null,timelineQualification:"Provider calls admissions calendar tentative.",
      funding:"Tuition and bench fees, base housing and benefits; annual stipend US$20,000 for MS or US$25,000–30,000 for PhD depending on progress and qualifications.",
      fees:"No fee to submit graduate application; third-party tests or translation may cost. No separate fellowship form; admitted students normally receive it, except specified externally sponsored or partnership arrangements.",
      eligibility:"Fall-round MS, MS/PhD and PhD; relevant prior credentials, minimum 3.0/4 equivalent, age 18 at entry and applicable English evidence, subject to provider programme rules.",
      fieldSources:{dates:sources.kaustTimeline,funding:sources.kaustFunding,feesAndAwardRoute:sources.kaustFAQ,eligibility:sources.kaustEligibility,application:sources.kaustApply}},
    {key:"unite-codas/erasmus-mundus-scholarship/2027",status:codasTermsReady?(checks.codas.portalSelectedProgrammeVisible?"archive_ready_for_fact_review":"archive_terms_ready_application_render_hold"):"hold_incomplete_capture",
      officialUrl:sources.codasAdmission,applicationUrl:sources.codasApply,
      opensOn:"2026-12-01",opensLocal:"09:00",closesOn:"2027-01-05",closesLocal:"15:00",printedZone:"GMT +2",
      zoneNote:"Preserve exactly as printed on provider page; do not infer or rewrite the timezone conversion. Attachments deadline Jan 12 15:00 GMT +2 is not the main application deadline.",
      funding:"Erasmus Mundus: €8,000 annual participation fee waived for normative two years and €1,400 per month for up to 24 months. Do not confuse with CoDaS-only or Premium waivers.",
      fees:"Application fee not verified; do not infer no fee.",
      eligibility:"Relevant bachelor’s and English requirements; no previous EMJM award for EMJM funding, plus destination and admission rules.",
      applicationCaveat:"Reached the exact provider-linked Studyinfo URL without submitting. Generic client shell is not equivalent to a verified intake form.",
      fieldSources:{dates:sources.codasAdmission,funding:sources.codasScholarship,eligibility:sources.codasAdmission,application:sources.codasApply}},
  ],
  heldNotArchived:[{key:"nlng/undergraduate-scholarship/2026-27",reason:"Exact scheme portal available but no independently archived current-cycle sponsor source or current funding amount; no seal claimed."}],
};
await mkdir(out,{recursive:false});
for(const [id, row] of Object.entries(seen)) if(row.bytes) await writeFile(resolve(out,id+".html"),row.bytes,{flag:"wx"});
await writeFile(resolve(out,"review-packet.json"),JSON.stringify(packet,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(packet,null,2));
if (!kaustReady && !codasTermsReady) throw Error("neither candidate reached archive review gate; inspect retained receipt holds");
