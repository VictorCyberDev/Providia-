/* Replays exact draft code against synthetic hooks, browser transport and insert sink. */
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { stripTypeScriptTypes } = require("node:module");
const { execFileSync } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");

const REF = "8a374b983975dd331ba7c1a9937f32cf5efc3bcc";
const A="src/components/article/ScholarshipPageActions.tsx";
const sha256={
  "src/lib/analytics.ts": "406b3e529e0a5ebe2848b507f8cf14a9c05166550c72ed276335696a8ec57a8b",
  "src/lib/growth/collect.ts": "b72db018a3e2d7689ac795232eeb8ae89c329847e069931eb454f4ee2d5814ed",
  "src/lib/analytics-privacy.ts": "a207a3fb5850b62351a5ea4a5a246b3c1628570706710b02bc1395fd146a4ca2",
  "src/lib/analytics-server.ts": "666ac5278dae5ac4b86e8335437471b21e3bebf333af273439939620d0634619",
  "src/lib/widgets/ratelimit.ts": "7207f2f1c9620cfc0af685db59c2df467a2a46b8aa0ab4be8446399b5e673de1",
  "src/components/shell/Tracker.tsx": "5e8c2bbe675cd2e751ea9ed649972e0262ff62b607c4a7bbd676ada0c6273471",
  "src/components/article/ScholarshipPageActions.tsx": "8c4e7319470e3b734453e879ee129bd1d4fd9c2486010e799bfb3610bf45e1a6"
};
function source(path) {
  const value=process.env.PROVIDIA_QA_SOURCE_JSON
    ? JSON.parse(process.env.PROVIDIA_QA_SOURCE_JSON)[path]
    : execFileSync("git", ["show", REF+":"+path], {encoding:"utf8"});
  assert.equal(createHash("sha256").update(value).digest("hex"),sha256[path],"Unexpected source bytes: "+path);
  return value;
}
const path="/opportunities/synthetic-verified-award";
const otherPath="/opportunities/another-synthetic-award";
let now=Date.parse("2026-12-04T02:30:00Z");
let state={user:null,plan:{tier:"free"},cookieConsent:undefined};
let modelPath=path, hydrated=false;
let hook=0;
const refs=[], deps=[], cleanups=[], queue=[];
const useEffect=(cb, d)=>{
  const i=hook++, previous=deps[i];
  if (!previous || d.some((x,j)=>!Object.is(x,previous[j]))) {
    deps[i]=d;
    queue.push(()=>{cleanups[i]?.();cleanups[i]=cb()});
  }
};
const useRef=(initial)=>{
  const i=hook++;
  return refs[i]??=( {current:initial} );
};
const storage=new Map();
const location={pathname:path,host:"localhost",search:"?utm_source=pregrant"};
const nav={webdriver:false,sendBeacon(url, blob){
  assert.equal(url,"/api/t");
  emissions.push(blob);
  return true;
}};
let emissions=[];
const document = {visibilityState:"visible",referrer:"https://example.invalid/pre-choice",
  addEventListener(){},removeEventListener(){}};
const window = {sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  localStorage:{getItem:k=>k==="pv:state:v2"?JSON.stringify({cookieConsent:state.cookieConsent}):null},
  addEventListener(){},removeEventListener(){}};
const ctx=vm.createContext({Date,Request,Response,process,location,window,document,navigator:nav,
  Blob,URL,URLSearchParams,crypto:globalThis.crypto,matchMedia:()=>({matches:false}),
  fetch(){throw Error("Unexpected transport or real network")}});
const aliases={
  "@/lib/analytics":"src/lib/analytics.ts",
  "@/lib/analytics-privacy":"src/lib/analytics-privacy.ts",
  "@/lib/analytics-server":"src/lib/analytics-server.ts",
  "@/lib/widgets/ratelimit":"src/lib/widgets/ratelimit.ts",
};
const stubs={
  "node:crypto":{createHash,randomBytes},
  "react":{useEffect,useRef},
  "next/navigation":{usePathname:()=>modelPath},
  "@/lib/store":{useHydrated:()=>hydrated,useStore:fn=>fn(state),getState:()=>state},
};
const modules=new Map();
function get(name){
  name=aliases[name]??name;
  if(modules.has(name))return modules.get(name);
  let m;
  if(stubs[name]){
    const ns=stubs[name];
    m=new vm.SyntheticModule(Object.keys(ns),function(){for(const k of Object.keys(ns))this.setExport(k,ns[k]);},{context:ctx});
  }else{
    let code;
    if(name===A){
      const text=source(A);
      const anchor=/<a\s+href=\{officialUrl\}[\s\S]*?onClick=\{\(\) => \{(\s*if \(getState\(\)\.cookieConsent\?\.analytics === true\) track\("scholarship_official_click"\);\s*)\}\}/g;
      const hits=[...text.matchAll(anchor)];
      assert.equal(hits.length,1,"Exact official anchor handler contract changed");
      code='import {track} from "@/lib/analytics"; import {getState} from "@/lib/store"; export const officialClick=()=>{'+hits[0][1]+'};';
    }else code=source(name);
    m=new vm.SourceTextModule(stripTypeScriptTypes(code,{mode:"transform"}),{context:ctx,identifier:name});
  }
  modules.set(name,m);
  return m;
}
async function load(name){
  const m=get(name);
  if(m.status==="unlinked") await m.link(n=>get(n));
  if(m.status==="linked") await m.evaluate();
  return m.namespace;
}
async function main(){
  const {Tracker}=await load("src/components/shell/Tracker.tsx");
  const {officialClick}=await load(A);
  const {handleCollect}=await load("src/lib/growth/collect.ts");
  const rows=[];
  async function drain(){
    for(const blob of emissions.splice(0)) {
      const response=await handleCollect(new Request("https://synthetic.invalid/api/t",{
        method:"POST",headers:{"user-agent":"Mozilla/5.0 Chrome/131.0 Safari/537.36"},body:await blob.text()}),{
        enabled:true,now:()=>now,salt:"local-synthetic-salt",insert:async row=>rows.push(row),
        recordSearchTerm:async()=>{throw new Error("Not a search case");}});
      assert.equal(response.status,204);
    }
  }
  const render=()=>{hook=0;Tracker();while(queue.length)queue.shift()();};
  const check=(label,fn)=>{fn();console.log("PASS "+label);};
  render();officialClick();
  hydrated=true;render();officialClick();await drain();
  check("hydrating and pre-consent CTA emit nothing",()=>assert.equal(rows.length,0));
  state.cookieConsent={analytics:true};render();await drain();
  check("initial grant emits one canonical view without attribution replay",()=>{
    assert.equal(rows.length,1);
    assert.equal(rows[0].kind,"view");
    assert.equal(rows[0].path,path);
    for(const k of ["referrer","utm_source","utm_medium","utm_campaign"])assert.equal(rows[0][k],null);
    assert.match(rows[0].session_id,/^[A-Za-z0-9_-]{16,64}$/);
  });
  now+=1000;officialClick();await drain();
  check("one actual CTA event pairs with same-path, same-session consented view",()=>{
    assert.equal(rows.length,2);assert.equal(rows[1].kind,"event");
    assert.equal(rows[1].name,"scholarship_official_click");
    assert.equal(rows[1].path,rows[0].path);assert.equal(rows[1].session_id,rows[0].session_id);
  });
  state.cookieConsent={analytics:false};render();officialClick();await drain();
  check("withdrawal stops CTA tracking",()=>assert.equal(rows.length,2));
  state.cookieConsent={analytics:true};render();await drain();
  check("regrant on the same visit does not manufacture another view",()=>assert.equal(rows.length,2));
  modelPath=otherPath;location.pathname=otherPath;now+=1000;render();await drain();
  check("following a new path emits a new same-session view, not a same-path match",()=>{
    assert.equal(rows.length,3);assert.equal(rows[2].path,otherPath);
    assert.equal(rows[2].session_id,rows[0].session_id);
  });
  nav.webdriver=true;officialClick();await drain();
  check("webdriver remains excluded after consent",()=>assert.equal(rows.length,3));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
