// Deterministic global institution directory from archived ROR and explicit reconciliation.
// Never produces official university letterheads, seals, letterheads, or endorsements.
import { readFileSync, writeFileSync } from "node:fs";
const raw=JSON.parse(readFileSync("docs/research/letterheads-global/evidence/ror-enrichment-current.json","utf8"));
const reconciliation=JSON.parse(readFileSync("docs/research/letterheads-global/reconciliation-28.json","utf8"));
if(raw.total!==350||raw.records?.length!==350) throw new Error("Expected 350 researched institutions");
if(reconciliation.selected.length+reconciliation.pending.length!==28) throw new Error("Expected all 28 unresolved names to have a disposition");
const map=new Map(reconciliation.selected.map(x=>[x.country+"|"+x.institution,x]));
const pending=new Set(reconciliation.pending.map(x=>x.country+"|"+x.institution));
const slug=s=>s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");
const ids=new Set(), names=new Set();
const rows=raw.records.map(x=>{
  const key=x.country+"|"+x.institution;
  if(names.has(key))throw new Error("Duplicate institution "+key);names.add(key);
  const exact=x.confidence==="exact"&&x.match?.country===x.country&&x.match?.status==="active";
  if(!exact && !map.has(key) && !pending.has(key)) throw new Error("Unreconciled name: "+key);
  if(exact && (map.has(key)||pending.has(key)))throw new Error("Exact match must not have manual override: "+key);
  const selected=map.get(key);
  const match=exact?x.match:selected;
  if(selected && !/^https?:\/\//.test(selected.website||""))throw new Error("Missing reviewed website: "+key);
  const id=match?.rorId??x.country.toLowerCase()+"-"+slug(x.institution);
  if(ids.has(id))throw new Error("Duplicate institution ID: "+id);ids.add(id);
  return {id,institution:x.institution,country:x.country,website:match?.website??"",rorId:match?.rorId??"",verification:exact?"registry-exact":selected?"registry-candidate":"research-pending"};
}).sort((a,b)=>a.country.localeCompare(b.country)||a.institution.localeCompare(b.institution));
if(rows.length!==350)throw new Error("Expected 350 final directory records");
writeFileSync("src/data/institutions-global.ts", `/** Global academic institution directory: 350 candidates, with explicit ROR match confidence.
 * Identity listings are not official stationery or university endorsement.
 */
export type InstitutionVerification = "registry-exact" | "registry-candidate" | "research-pending";
export interface GlobalInstitution { id: string; institution: string; country: string; website: string; rorId: string; verification: InstitutionVerification }
export const GLOBAL_INSTITUTIONS: GlobalInstitution[] = ${JSON.stringify(rows,null,2)};
`);
console.log(JSON.stringify({count:rows.length,verifiedInROR:rows.filter(x=>x.verification==="registry-exact").length,candidates:rows.filter(x=>x.verification==="registry-candidate").length,unresolved:rows.filter(x=>x.verification==="research-pending").length}));
