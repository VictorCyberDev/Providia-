"use strict";
const assert = require("node:assert/strict");

// State is RAM-only in a single isolated facilitator trial. No browser or I/O.
const initial = () => ({phase:"idle", candidate:false, sampled:false, rubric:false});
const types = new Set(["grant","reject","withdraw","sample","reveal","attest","acknowledge","finish"]);
function step(s,e) {
  if (!e || typeof e !== "object" || Array.isArray(e) || !types.has(e.type)) return [s,null];
  const allowed = e.type==="attest"?["type","checks"]:["type"];
  if (Object.keys(e).some(k=>!allowed.includes(k))) return [s,null];
  if (s.phase==="closed") return [s,null];
  if (e.type==="withdraw" || e.type==="reject") return [{...initial(),phase:"excluded"},null];
  if (s.phase==="excluded") return [s,null];
  switch(e.type) {
    case "grant": return s.phase==="idle"?[{...s,phase:"opted-in"},null]:[s,null];
    case "sample": return s.phase==="opted-in"?[{...s,sampled:true},null]:[s,null];
    case "attest": {
      const c=e.checks;
      if (s.phase!=="opted-in" || !s.sampled || !Array.isArray(c) || c.length!==4 || !c.every(x=>typeof x==="boolean")) return [s,null];
      const rubric=c.every(x=>x===true);
      return [{...s,rubric,candidate:false},null];
    }
    case "acknowledge": return s.phase==="opted-in" && s.sampled && s.rubric?[{...s,candidate:true},null]:[s,null];
    case "finish":
      if (s.phase==="opted-in" && s.sampled) return [{...initial(),phase:"closed"}, {practiceAttempts:1, selfAttestedRubricPasses:s.candidate?1:0}];
      return [{...initial(),phase:"closed"},null];
    default: return [s,null]; // Model answer reveal is intentionally not recorded.
  }
}
const event=(type, checks)=>checks===undefined?{type}:{type,checks};
const trial=(events)=>events.reduce(([s,out],e)=>{const [next,result]=step(s,e);return[next,[...out,...(result?[result]:[])]]},[initial(),[]])[1];
const g=event("grant"), b=event("sample"), a=event("attest",[true,true,true,true]), c=event("acknowledge"), f=event("finish");
const zero={practiceAttempts:1,selfAttestedRubricPasses:0}, one={practiceAttempts:1,selfAttestedRubricPasses:1};
const cases=[
 [[],[]],[[b,a,c,f],[]],[[g,f],[]],[[g,b,event("reveal"),f],[zero]],
 [[g,b,a,f],[zero]],[[g,b,c,a,f],[zero]],[[g,b,a,c,f],[one]],
 [[g,b,a,c,b,a,c,f,f],[one]],[[g,b,a,c,event("withdraw"),f],[]],
 [[event("reject"),g,b,a,c,f],[]],[[g,b,event("withdraw"),g,b,a,c,f],[]],
 [[g,b,event("attest",[true,true,true,false]),c,f],[zero]],
 [[g,b,event("attest",[true,true,true,1]),c,f],[zero]],
 [[g,b,{type:"attest",checks:[true,true,true,true],notes:"fictional note"},c,f],[zero]],
 [[g,b,a,c,event("attest",[true,false,true,true]),f],[zero]],
 [[g,b,a,c,f,event("withdraw"),g,b,a,c,f],[one]],
 [[g,{type:"sample",name:"fictional"},a,c,f],[]],
];
for(const [input,out] of cases) assert.deepEqual(trial(input),out);
assert.deepEqual(step(initial(),event("reveal")),[initial(),null]);
console.log((cases.length+1)+" synthetic checks passed");
