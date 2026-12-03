// Read-only public provider capture for the fixed Westminster pilot.
// Only this reviewed hostname/path list may be fetched. No logins or submissions.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildReceipt, htmlToText } from "./scholarship-capture-manifest.mjs";

const ROOT = "https://www.westminster.ac.uk";
const base = ROOT+"/research/graduate-school/graduate-school-funding-schemes";
const staticPath = ROOT+"/sites/default/public-files/general-documents/";
const urls = [
  ["01-award.html", base+"/globally-engaged-research-doctoral-scholarship-scheme", "text/html"],
  ["02-funding-index.html",base,"text/html"],
  ["03-guidelines.pdf",staticPath+"Globally-Engaged-Research-Doctoral-Scholarship-Scheme-26-27-Guidelines.pdf","application/pdf"],
  ["04-blank-application.docx",staticPath+"Globally-Engaged-Research-Doctoral-Scholarship-Scheme-26-27-Application-Form.docx",
   "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ["05-faq.pdf",staticPath+"globally-engaged-research-doctoral-scholarship-scheme-faqs_2.pdf","application/pdf"],
];
const sourceURL = urls[0][1];
const applyURL = urls[3][1];
const outputDir = resolve(process.argv[2] ?? "");
if (process.argv.length !== 3 || !outputDir.endsWith("/westminster-source-archive")) {
  throw new Error("pass an explicit dedicated westminster-source-archive output path");
}

async function capture([name,url,expectedType]) {
  const resp = await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(25_000),
    headers:{Accept:"*/*","User-Agent":"Mozilla/5.0 (compatible; ProvidiaSourceReview/1.0)"}});
  const contentType=resp.headers.get("content-type");
  const receipt={ sourceUrl:url, finalUrl:resp.url, checkedAtUtc:new Date().toISOString(),
    httpStatus:resp.status, contentType, captureKind:expectedType==="text/html"?"response-html":"supporting-binary" };
  if (resp.status!==200 || resp.url!==url || contentType?.split(";")[0]?.trim().toLowerCase()!==expectedType) {
    throw new Error(JSON.stringify({name,outcome:"hold",...receipt}));
  }
  const bytes=Buffer.from(await resp.arrayBuffer());
  if (bytes.length<250 || bytes.length>2_000_000) throw new Error(name+": unsupported archive size");
  const docxOK=expectedType!=="application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    bytes.subarray(0,4).equals(Buffer.from([0x50,0x4b,0x03,0x04]));
  if (!docxOK || (expectedType==="application/pdf" && bytes.subarray(0,5).toString()!=="%PDF-"))
    throw new Error(name+": unexpected source signature");
  const digest=createHash("sha256").update(bytes).digest("hex");
  const manifest=expectedType==="text/html"?buildReceipt(receipt,bytes):
    {...receipt,outcome:"supporting_document_only",artifactByteSha256:digest,collectorTextSha256:null};
  if (expectedType==="text/html" && manifest.outcome!=="needs_fact_review") throw new Error(name+": HTML did not pass source receipt checks");
  return {name,bytes,manifest};
}

const captures=await Promise.all(urls.map(capture));
const awardHTML=captures[0].bytes.toString("utf8");
const awardText=htmlToText(awardHTML,20_000).replace(/\s+/g," ").replace(/(?<=\d),(?=\d{3}\b)/g,"").toLowerCase();
const indexText=htmlToText(captures[1].bytes.toString("utf8"),20_000).replace(/\s+/g," ").toLowerCase();
const awardTitle=awardHTML.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.toLowerCase() ?? "";
const requiredAward=["2 november 2026","29 january 2027","1250","1500","2000",
  "doctoral researchers","phd co-ordinator","graduate school"];
const requiredIndex=["globally engaged research doctoral scholarship","doctoral researchers"];
if (!awardTitle.includes("globally engaged research doctoral scholarship") ||
    requiredAward.some(s=>!awardText.includes(s.replace(/\s+/g," "))) ||
    requiredIndex.some(s=>!indexText.includes(s)) ||
    !awardHTML.includes(new URL(applyURL).pathname)) {
  throw new Error("provider content did not corroborate the expected current call or form route");
}
const checkedDay=captures[0].manifest.checkedAtUtc.slice(0,10);
if (checkedDay<"2026-11-02" || checkedDay>="2027-01-29") throw new Error("review snapshot outside full-day current window");
if (captures.some(c=>c.manifest.checkedAtUtc.slice(0,10)!==checkedDay)) throw new Error("capture crossed UTC day; begin fresh review");
const candidate={
  approved:false,published:false,state:"review_candidate_only",checkedDay,
  title:"University of Westminster Globally Engaged Research Doctoral Scholarship – Call 2",
  slug:"westminster-globally-engaged-research-doctoral-scholarship-call-2-2027",
  provider:"University of Westminster",type:"scholarship",hostCountry:"GB",levels:["postgraduate"],fields:["any"],
  officialUrl:sourceURL,applicationUrl:applyURL,
  sources:[sourceURL,urls[1][1]],
  opens:"2026-11-02",deadline:"2027-01-29",
  deadlineNote:"Provider lists a 5 p.m. cutoff; confirm university local London time and allow time for institutional sign-off.",
  funding:"partial",amountText:"Eligible costs up to £1,250 for conference presentation, £1,500 for training or event organization, or £2,000 for doctoral-researcher-led training.",
  eligibleCountries:"any",
  eligibilityNote:"Only fully enrolled University of Westminster doctoral researchers (including part-time and distance learners) who have not yet been awarded their doctorate before the eligible activity; not a fee award for prospective students.",
  feeNote:"No application charge stated on the official scheme guidance. Not a tuition, meals, or general living-cost award; restrictions on costs apply.",
  applicationSteps:["Use the current blank application form and complete both required parts.","Obtain university sign-off via the School PhD Coordinator.","Submit the completed form to the Graduate School via the contact named by the official scheme before the cutoff."],
  evidenceAttribution:{dates:sourceURL,openStatus:sourceURL,funding:sourceURL,eligibility:[sourceURL,urls[1][1]],
    applicationRoute:[sourceURL,applyURL],supportingGuidelines:urls[2][1],supportingFAQ:urls[4][1]},
  domain:{providerId:"provider:university-of-westminster",providerSlug:"university-of-westminster",
    programmeId:"programme:university-of-westminster:globally-engaged-research-doctoral-scholarship",
    programmeSlug:"globally-engaged-research-doctoral-scholarship",
    cycleId:"cycle:westminster-globally-engaged-research-doctoral-scholarship-call-2-2027",
    cycleKey:"2026-27-call-2",kind:"scholarship",legacySlug:"westminster-globally-engaged-research-doctoral-scholarship-call-2-2027"},
  releaseBlockers:["human fact review and fresh catalogue reconciliation","same-day evidence seal","full staging go/no-go and publication authorization"],
};
await mkdir(outputDir,{recursive:false});
for(const c of captures) await writeFile(resolve(outputDir,c.name),c.bytes,{flag:"wx"});
const evidence={candidate,observations:captures.map(c=>({archiveFile:c.name,...c.manifest}))};
await writeFile(resolve(outputDir,"evidence-manifest.json"),JSON.stringify(evidence,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(evidence,null,2));
