const assert=require('node:assert/strict'), http=require('node:http'), {performance}=require('node:perf_hooks');
const {readFileSync}=require("node:fs"), {execFileSync}=require("node:child_process"), {createHash}=require("node:crypto"), {stripTypeScriptTypes}=require("node:module");
const commit="c631ca661d6fe2220919eb60b59180e9e7a91f02";
const source=process.argv[2]?readFileSync(process.argv[2],"utf8"):execFileSync("git",["show",commit+":src/data/runtime.ts"],{encoding:"utf8"});
assert.equal(createHash("sha256").update(source).digest("hex"),"4db5224f8141c7b90dec0aaa4df119c747ee1c6bd2b6009f4aef659a1a99979e", "only the pinned source is accepted");
const OPPORTUNITIES=[{slug:"only-bundled",officialUrl:"https://provider.example.test/current",deadline:"2027-01-03"}];
const offKey=str=>str, normalize=item=>item;
// Pull the isolated transport and fallback functions from the exact released draft source.
// Only unrelated opportunity normalization and bundled dataset dependencies are replaced.
const before="async function collected()";
const after="export async function getRuntimeOpportunity(";
const startAt=source.indexOf(before), endAt=source.indexOf(after,startAt);
assert.ok(startAt>=0 && endAt>startAt, "runtime source slice missing");
const transport=stripTypeScriptTypes(source.slice(startAt,endAt).replace("export async function getRuntimeOpportunities","async function getRuntimeOpportunities"));
const getRuntimeOpportunities=Function("OPPORTUNITIES","offKey","normalize",transport+"\nreturn getRuntimeOpportunities;")(OPPORTUNITIES,offKey,normalize);
async function experiment(label, respond) {
  let hits=0,disconnected=0;
  const httpServer=http.createServer((req,res)=>{
    hits++;
    assert.equal(req.url,"/rest/v1/collected_opportunities?select=record&status=eq.live&limit=2000");
    assert.equal(req.headers.apikey,"local-fake-public-key");
    res.on("close",()=>disconnected++);
    respond(res);
  });
  await new Promise(resolve=>httpServer.listen(0,"127.0.0.1", resolve));
  const url="http://127.0.0.1:"+httpServer.address().port;
  return {label,hits:()=>hits,disconnected:()=>disconnected,url,stop:()=>{httpServer.close();httpServer.closeAllConnections()}};
}
(async()=>{
  const modes=[
    ["suppresses response headers",()=>{}],
    ["stalls response body",res=>{res.writeHead(200,{"content-type":"application/json"});res.write('[{"record":');}],
    ["normal verified runtime response",res=>{res.setHeader("Content-Type","application/json");res.end(JSON.stringify([{record:{slug:"live-fixture",officialUrl:"https://provider.example.test/other",deadline:"2027-01-02"}}]));}],
  ];
  for(const [label,respond] of modes){
    const box=await experiment(label,respond);
    try{
      process.env.NEXT_PUBLIC_SUPABASE_URL=box.url; process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="local-fake-public-key";
      const start=performance.now();
      const signal = label.startsWith("normal") ? [await getRuntimeOpportunities(), await getRuntimeOpportunities()] : [await getRuntimeOpportunities()];
      const elapsed=Math.round(performance.now()-start);
      const good=label.startsWith("normal");
      assert.ok(good ? elapsed<1500 : elapsed>=19_800&&elapsed<23_000);
      assert.equal(box.hits(),good?2:1);
      for(const row of signal)assert.deepEqual(row.map(x=>x.slug),good?["live-fixture","only-bundled"]:["only-bundled"]);
      console.log(JSON.stringify({label,elapsedMs:elapsed,requestCount:box.hits(),resultSlugs:signal.map(a=>a.map(x=>x.slug))}));
    } finally {box.stop()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
