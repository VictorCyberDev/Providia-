// Generate the neutral, registry-matched institution directory from archived ROR evidence.
// Never generates official letterhead stationery or logos.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const current="docs/research/letterheads-global/evidence/ror-enrichment-current.json";
const input=existsSync(current)?current:"docs/research/letterheads-global/evidence/ror-enrichment-44323146784.json";
const raw=JSON.parse(readFileSync(input,"utf8"));
if(raw.total!==350 || raw.records?.length!==350) throw new Error("Research batch must have 350 rows");
const records=raw.records.filter(r=>r.confidence==="exact" && r.match?.country===r.country && r.match?.status==="active");
const ids=new Set();
const list=records.map(r=>{
  if(!r.match?.rorId || ids.has(r.match.rorId))throw new Error("Missing/duplicate ROR organization ID");
  ids.add(r.match.rorId);
  if(!/^https?:\/\//.test(r.match.website??""))throw new Error("Missing official registry website for "+r.institution);
  return {id:r.match.rorId,institution:r.institution,country:r.country,website:r.match.website,rorId:r.match.rorId};
}).sort((a,b)=>a.country.localeCompare(b.country)||a.institution.localeCompare(b.institution));
const data=`/** ROR-matched institutional identities only. NOT permission to use logos or issue stationery. */\nexport interface GlobalInstitution { id: string; institution: string; country: string; website: string; rorId: string }\nexport const GLOBAL_INSTITUTIONS: GlobalInstitution[] = ${JSON.stringify(list,null,2)};\n`;
writeFileSync("src/data/institutions-global.ts",data);
console.log("generated "+list.length+" neutral institutional identity records");
