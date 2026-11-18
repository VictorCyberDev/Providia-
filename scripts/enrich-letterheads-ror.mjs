// One-time catalog research enrichment using the public ROR v2 registry.
// Run: node scripts/enrich-letterheads-ror.mjs
// Output is NEVER an approved/usable official letterhead.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const queue=JSON.parse(readFileSync("docs/research/letterheads-global/priority-10-countries.json","utf8"));
const normalized=(s)=>String(s??"").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\\s+/g," ");
const common=(a,b)=>a.split(" ").filter(x=>b.split(" ").includes(x)).length;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const results=new Array(queue.records.length);
async function getRecord(entry) {
  let lastError="";
  for(let attempt=0;attempt<3;attempt++) {
    try {
      const u="https://api.ror.org/v2/organizations?query="+encodeURIComponent(entry.institution);
      const response=await fetch(u,{headers:{"Accept":"application/json","User-Agent":"Providia-University-Catalog-Research/1.0 (registry enrichment)"}});
      if(response.status===429 || response.status>=500) {lastError="HTTP "+response.status;await sleep(1500*(attempt+1));continue;}
      if(!response.ok)throw new Error("HTTP "+response.status);
      const data=await response.json();
      const matches=(data.items??[]).map(x=>{
        const names=(x.names??[]).map(n=>n.value).filter(Boolean);
        const country=(x.locations??[]).map(l=>l.geonames_details?.country_code).find(Boolean)??"";
        const wanted=normalized(entry.institution);
        const matchName=names.some(n=>normalized(n)===wanted);
        const bestOverlap=Math.max(0,...names.map(n=>common(wanted,normalized(n))));
        const words=wanted.split(" ").length;
        const score=(country===entry.country?25:0)+(matchName?70:Math.min(40,Math.round(40*bestOverlap/Math.max(1,words))))+(x.status==="active"?5:0);
        const website=(x.links??[]).find(l=>l.type==="website")?.value??"";
        return {rorId:x.id,name:names[0]??"",country,status:x.status??"",website,score,exactNameMatch:matchName};
      }).sort((a,b)=>b.score-a.score);
      const best=matches[0]??null;
      const confidence=best&&best.score===100?"exact":best&&best.score>=85?"strong":best&&best.score>=60?"candidate":"none";
      return {...entry,registry:"ROR v2",registrySource:u,match:best,alternatives:matches.slice(1,3),confidence,approval:"NOT_AUTHORIZED_FOR_STATIONERY",checkedAt:new Date().toISOString()};
    } catch(e){lastError=String(e);await sleep(900*(attempt+1));}
  }
  return {...entry,registry:"ROR v2",match:null,confidence:"error",approval:"NOT_AUTHORIZED_FOR_STATIONERY",error:lastError,checkedAt:new Date().toISOString()};
}
const concurrency=3;
let cursor=0;
await Promise.all(Array.from({length:concurrency},async()=>{
  while(cursor<queue.records.length){
    const i=cursor++;
    results[i]=await getRecord(queue.records[i]);
    await sleep(750);
  }
}));
const counts={};for(const r of results)counts[r.confidence]=(counts[r.confidence]??0)+1;
mkdirSync("artifacts/letterheads-global",{recursive:true});
writeFileSync("artifacts/letterheads-global/ror-enrichment.json",JSON.stringify({generatedAt:new Date().toISOString(),source:"ROR API v2 public-domain metadata",total:results.length,counts,records:results},null,2)+"\\n");
writeFileSync("artifacts/letterheads-global/report.md",`# ROR identity enrichment\\n\\nTotal: ${results.length}\\n\\n${Object.entries(counts).map(([k,v])=>`- ${k}: ${v}`).join("\\n")}\\n\\nEvery record remains unapproved for official stationery. ROR validates institutional identity and metadata, not crest licensing or letterhead rights.\\n`);
console.log(JSON.stringify({total:results.length,counts},null,2));
if(results.length!==350)process.exitCode=1;
