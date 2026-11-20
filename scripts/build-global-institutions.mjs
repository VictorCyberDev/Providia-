// Deterministic neutral institution directory from archived public ROR research and source reconciliation.
// This file must never create official seals, crests, letterheads, signatures, or endorsement.
import { readFileSync, writeFileSync } from "node:fs";
const raw=JSON.parse(readFileSync("docs/research/letterheads-global/evidence/ror-enrichment-current.json","utf8"));
const audit=JSON.parse(readFileSync("docs/research/letterheads-global/reconciliation-28.json","utf8"));
if(raw.records?.length!==350)throw new Error("Expected 350 institutional research rows");
if(audit.selected.length!==21||audit.pending.length!==7)throw new Error("28 non-exact identity records must be adjudicated");
const selected=new Map(audit.selected.map(x=>[x.country+"|"+x.institution,x]));
const pending=new Map(audit.pending.map(x=>[x.country+"|"+x.institution,x]));
const aliases={"ZA|Emeris (The IIE)":"ZA|IIE Varsity College"};
const slug=s=>s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");
const ids=new Set(),names=new Set();
const rows=raw.records.map(x=>{
  const oldKey=x.country+"|"+x.institution;
  const key=aliases[oldKey]??oldKey;
  const exact=x.confidence==="exact"&&x.match?.country===x.country&&x.match?.status==="active";
  const s=selected.get(key),p=pending.get(key);
  if(!exact&&!s&&!p)throw new Error("Research entry has no reconciliation disposition: "+key);
  if(p&&(!/^https:\/\//.test(p.website)||!Array.isArray(p.sources)||p.sources.length<2))throw new Error("No sourced institutional website: "+key);
  const match=exact?x.match:s;
  const name=p?.canonicalName??x.institution;
  const id=match?.rorId??x.country.toLowerCase()+"-"+slug(name);
  if(ids.has(id))throw new Error("Duplicate ROR/identity ID: "+id);ids.add(id);
  if(names.has(x.country+"|"+name))throw new Error("Duplicate canonical institution name: "+name);names.add(x.country+"|"+name);
  return {id,institution:name,country:x.country,website:match?.website??p?.website??"",rorId:match?.rorId??"",verification:exact?"registry-exact":s?"registry-candidate":p?"official-site-identified":"research-pending"};
}).sort((a,b)=>a.country.localeCompare(b.country)||a.institution.localeCompare(b.institution));
if(rows.length!==350)throw new Error("Unexpected global university directory count");
writeFileSync("src/data/institutions-global.ts", `/** Neutral global university identity directory. Not an official-letterhead asset collection.
 * Regulator/registry matching never implies university-issued stationery or partnership.
 */
export type InstitutionVerification = "registry-exact" | "registry-candidate" | "official-site-identified" | "research-pending";
export interface GlobalInstitution { id: string; institution: string; country: string; website: string; rorId: string; verification: InstitutionVerification }
export const GLOBAL_INSTITUTIONS: GlobalInstitution[] = ${JSON.stringify(rows,null,2)};
`);
console.log(JSON.stringify({total:rows.length,rorExact:rows.filter(x=>x.verification==="registry-exact").length,rorCandidate:rows.filter(x=>x.verification==="registry-candidate").length,officialSite:rows.filter(x=>x.verification==="official-site-identified").length}));
