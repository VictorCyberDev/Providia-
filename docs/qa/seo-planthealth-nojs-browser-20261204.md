# PlantHealth signed-out no-JavaScript browser fixture

December 4, 2026 UTC. Exact draft parent `497ee38e05d3d5f3a08762848e69292739e95722`, not the public site. This extends the [earlier component replay](https://github.com/VictorCyberDev/Providia-/blob/b0b549bcea133e37c16506e852700b8d293eab4d/docs/qa/seo-planthealth-fixture-render-20261204.md) from static HTML assertions to actual Chromium browser parsing, visibility, and native keyboard interaction. Three isolated fixtures passed in Chromium **158.0.8127.0**, Playwright Core 1.63.0, with JavaScript disabled and no live HTTP. Chromium setup reused the integrity-checked [local browser proof](https://github.com/VictorCyberDev/Providia-/blob/c7f1c780360e13bd8c06f3aa2bb0959a5bd85355/docs/qa/native-share-and-offline-kit-browser-20261204.md).

| Browser viewport | Synthetic evidence | Outcome |
| --- | --- | --- |
| 320 px mobile, pilot off | Civil date plus public note | 23:59 CET visible in deadline and FAQ only. |
| 390 px mobile, pilot on | Civil date and independent machine-only timestamp, no public note | No hour invented; pilot signup wording does not gate official provider access. |
| 1280 px desktop, pilot off | No verified deadline | “Check the official call” visible, no time invented. |

Every case showed one H1 and all three distinct hero/checklist/sidebar native official-provider and optional /signup links as visible. The provider anchor was exactly the reviewed HTTPS intake URL, no campaign query, with a new-tab target and noopener/noreferrer. No-account notice remained visible. Native Enter opened the share disclosure, revealing the exact public URL without hydration, clipboard or device buttons. No external links were opened; the sole request per case was fulfilled in-process with the synthetic HTML. No application, catalogue access, live deployment, Search Console change, or production interaction was attempted.

This is an exact **component** SSR fixture, not a real Next.js route, authentication integration, metadata/robots assertion, app stylesheet, full mobile visual/layout QA, actual browser sharing, or runtime-catalogue proof. Use the existing `REQUIRE_RUNTIME_SCHOLARSHIP=1` suite with a designated disposable catalogue to close the remaining route-level gap. Timing here is a reviewed synthetic input, not a new official publication or approval to edit this programme.

## Reproduction

Fetch `src/components/article/{RuntimeOpportunityArticle,ScholarshipPageActions,CanonicalScholarshipShare}.tsx` and `src/components/opportunity/DeadlineChip.tsx` at the exact parent. Run with the checked Chromium and dependency locations shown below (React/React DOM 19.2.8; TypeScript 5.9.3); replace temporary paths if necessary. Next Link, icons, badge, demo clock, country/canonical helper, signed-out state and analytics are intentional stubs. The browser itself is real.

```js
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const rr=createRequire('/tmp/providia-0505-analysis/node_modules/react/package.json');
const R=rr('react'), ts=rr('typescript'), {renderToStaticMarkup}=rr('react-dom/server');
const { chromium }=require('/tmp/providia-browser08/node_modules/playwright-core');
const files=['RuntimeOpportunityArticle.tsx','ScholarshipPageActions.tsx','CanonicalScholarshipShare.tsx','DeadlineChip.tsx'].map(p=>require('node:fs').readFileSync(p,'utf8'));
const PROVIDER='https://www.planthealth.upv.es/user/create_applicant';
const SLUG='planthealth-erasmus-mundus-2027-2029', CORRECT='https://providia.app/opportunities/'+SLUG;
function render(fixture,pilot){
 const Link=({href,children,...props})=>R.createElement('a',{href,...props},children);
 const Badge=({children})=>R.createElement('span',null,children);
 const die=()=>{throw Error('unexpected client callback during SSR');};
 const icon=()=>null, now='2026-12-04';
 const stubs={'next/link':{default:Link},'lucide-react':{ExternalLink:icon,ArrowRight:icon,Clock:icon},'@/components/ui/Badge':{Badge},'@/lib/format':{daysUntil:(d,n)=>Math.ceil((Date.parse(d)-n.getTime())/86400000)},'@/data':{countryName:()=> 'Spain',DEMO_TODAY:now},'@/lib/config':{SITE_URL:'https://providia.app'},'@/lib/search':{programmeCanonicalPath:()=>'/opportunities/'+SLUG},'@/lib/analytics':{track:die},'@/lib/store':{getState:die,useHydrated:()=>false,useStore:()=>null},'@/lib/scholarship-save-intent':{scholarshipAppPath:()=>'/app',SCHOLARSHIP_SAVE_PILOT:pilot},'./scholarshipSaveClient':{rememberScholarshipIntent:die}};
 const load=i=>{const m={exports:{}};const source=ts.transpileModule(files[i],{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',source)(k=>Object.hasOwn(stubs,k)?stubs[k]:rr(k),m,m.exports);return m.exports;};
 stubs['@/components/opportunity/DeadlineChip']=load(3);
 stubs['./CanonicalScholarshipShare']=load(2);
 stubs['@/components/article/ScholarshipPageActions']=load(1);
 const {RuntimeOpportunityArticle}=load(0);
 const o={slug:SLUG,title:'PlantHealth test fixture', provider:'PlantHealth', officialUrl:PROVIDER, country:'ES', summary:'Synthetic applicant-facing test fixture', lastVerified:now, requirements:[], eligibility:{}, deadline:'2026-12-31', funding:'partial', levels:['Master’s'],fields:['Plant health'],...fixture};
 return '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline fixture</title>'+renderToStaticMarkup(R.createElement(RuntimeOpportunityArticle,{opportunity:o}))+'</html>';
}
(async()=>{
 const browser=await chromium.launch({executablePath:'/tmp/providia-browser08/headless-shell',headless:true,args:['--disable-dev-shm-usage']});
 try {
  for(const [name,width,pilot,fixture,count] of [
   ['verified-time',320,false,{deadlineNote:'31 December at 23:59 CET'},2],
   ['date-only',390,true,{deadlineAt:'2026-12-31T22:59:00Z'},0],
   ['unknown-time',1280,false,{deadline:''},0]
  ]){
   const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width,height:760},isMobile:width<500,hasTouch:width<500});
   const url='http://127.0.0.1:31337/qa/'+name;
   let requests=0;
   await ctx.route('**/*',route=>{if(route.request().url()===url){requests++;return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:render(fixture,pilot)});}throw Error('unexpected network request');});
   const p=await ctx.newPage();await p.goto(url);
   assert.equal(await p.getByRole('heading',{level:1}).count(),1);
   assert.ok(await p.getByRole('heading',{level:1}).isVisible());
   for(const location of ['hero','checklist','bottom']){
    const actions=p.locator('[data-action-placement="'+location+'"]');
    const official=actions.getByRole('link',{name:'View official provider page',exact:true});
    const readiness=actions.getByRole('link',{name:pilot?'Create a free account to save this scholarship':'Prepare with a free Providia account',exact:true});
    assert.ok(await official.isVisible());assert.ok(await readiness.isVisible());
    assert.equal(await official.getAttribute('href'),PROVIDER);
    assert.equal(await official.getAttribute('target'),'_blank');
    assert.deepEqual((await official.getAttribute('rel')).split(/\s+/).sort(),['noopener','noreferrer']);
    assert.equal(await readiness.getAttribute('href'),'/signup');
    assert.ok(await actions.getByText(/No Providia account is needed/).isVisible());
   }
   const native=p.locator('summary').filter({hasText:'Share this scholarship'});
   assert.equal(await p.getByLabel('Public scholarship link').isVisible(),false);
   await native.focus();await p.keyboard.press('Enter');assert.ok(await p.getByLabel('Public scholarship link').isVisible());
   assert.equal(await p.getByLabel('Public scholarship link').inputValue(),CORRECT);
   assert.equal(await p.getByRole('button', {name:/Share with your apps|Copy link/}).count(),0);
   const visible=await p.locator('article').innerText();
   assert.equal((visible.match(/23:59 CET/g)||[]).length,count);
   assert.equal(visible.includes('Check the official call'), name==='unknown-time');
   assert.equal(await p.locator('script').count(),0); assert.equal(requests,1);
   console.log(name+': '+width+'px, signed-out=noJS, one H1, all 3 native provider links and optional readiness visible, deadline boundary and Enter disclosure pass');
   await ctx.close();
  }
  console.log('Chromium '+browser.version());
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
```
