# December 4 release checkpoint: exact coverage and a bounded editorial option

**Superseded editorial candidate: do not deploy `a19eb97a4822fdba04d9e9ec9d07a537a7fdde60`.** This document retains the original successful schema/server-render evidence only. Signed-out rendering concealed version drift: the production registry hashes normalized complete course data, including prose, and preserves the first hash registered. No target 1.0.0 rows were present on read-only production check; do not infer a live failure. First registration of an altered hash could nevertheless make a later rollback unsafe. The [replacement draft](https://github.com/VictorCyberDev/Providia-/commit/68443536f7019918d1120501e0e795a8ffc48129) restores the authored blobs and displays corrections only via a presentation projection. Using the exact original service with an in-memory mirror of the version registry and grade store, the old data-only version was rejected for each course, while the corrected source accepted two synthetic checkpoints per course and retained progress. This did not touch production or prove hosted accounts. Full combined checks are pending. Detached rollback `94727ffe72a7a21da38bc3c1f4e9b8f8822bea75` matches the live Git tree exactly, not an operational rollback of a persisted registry hash.


**Do not merge or deploy the full draft.** PR #42 was tested against production base `abfd04908cbb0bb26f54f30a75e99648efdb21ee` and draft head `4ea6816780b471f154ea59ddbae7589706fe5a4d`. Its [combined run](https://github.com/VictorCyberDev/Providia-/actions/runs/47264461764/job/144811587490) tested GitHub's merge snapshot and reported 3,151 passed, 46 skipped, no retry/flaky summary. The [disposable database run](https://github.com/VictorCyberDev/Providia-/actions/runs/47264461757/job/144811587232) rehearsed signup authority on an isolated database, applied the M3 range on a dependency mirror, and passed final schema invariants. It did not test hosted providers or change production.

## What the 46 skips actually mean

The table matches Playwright reporter records by exact test path and title to a passing run in the other project, not just by totals. Counts are instances.

| Check | Skipped | Same title passed in suite | What remains at this snapshot |
| --- | ---: | ---: | --- |
| Sitemap/findability server-output suite | 5 | 5 | Desktop carries the explicitly single-project assertions. No production index checks. |
| Print to PDF | 1 | 1 | Explicit desktop print scope. |
| Twin Home and workspace navigation | 17 | 17 | Desktop project runs its own desktop and phone viewport variations. A desktop browser with phone sizing is not a separate mobile-browser result. |
| Authority SQL export | 1 | 0 | Run exact compiler with its isolated SQL rehearsal, not any live distribution route. |
| Control Room SQL-to-UI contract | 3 | 0 | Real disposable migrations plus contract fixtures and PII suppression; separate from narrower M3 database job. |
| Mastery wrong-answer tests | 2 | 0 | Reviewer-only lesson items have no independent machine checks. This is not a rubric review. |
| Strict course matrix | 1 | 0 | Earlier structural strict run is evidence for its own exact head, not a new strict pass here. |
| AI Lecturer/checkpoints accessibility harness | 10 | 0 | Earlier isolated project covered the five titles in both projects on a different head. Exact release-host accessibility/provider path remains unproven. |
| Source change/scam provenance detail | 4 | 0 | CI catalogue supplies neither matching changed nor warning fixture in both projects. |
| Scholarship detail official link and signup | 2 | 0 | App workflow has no runtime catalogue configured. Previous disposable catalogue rehearsal is separate, not an observed production journey. |
| **Totals** | **46** | **23** | **23 do not have a passing instance of the same test in this combined run.** |

The 320px visible Search and native public scholarship lesson both passed desktop and mobile on the current draft. The seven-tool MCP gate, exact Commonwealth cutoff plus application steps and DB signup rehearsal are independently traceable in these logs. Avoid treating skipped cases or fixtures as live-user evidence.

## Optional narrower package if the owner prioritizes early improvements

Compare a **fresh branch from verified live base**, not an arbitrary partial merge of #42. A feasible trial is exactly three existing course data paths:

- `content/courses/behavioral-interviews.json`: one lesson gains an explanation and worked example and revises optional practice.
- `content/courses/negotiation.json`: one lesson corrects arithmetic in a worked example and optional practice.
- `content/courses/scholarship-application-mastery.json`: one lesson expands its final worked audit and optional self-check.

Deep parsed compare of live git blobs against draft: respectively 5, 10 and 6 changed leaf/subtree paths, confined to the cited lessons' explanatory or optional worked-example/practice fields. All three retain version 1.0.0, all 36 lesson identities, every checkpoint and all graded/completion fields. The production schema already permits an optional worked example of at least three steps. Direct read-only live HTTP checks returned self-resolving 200 with native H1, practice and checkpoint for [Behavioral Interviews](https://providia.app/learn/behavioral-interviews/results-and-reflection), [Negotiation](https://providia.app/learn/negotiation/concessions-and-packages) and [Scholarship Application Mastery](https://providia.app/learn/scholarship-application-mastery/final-audit-and-submission). Existing live Negotiation and Scholarship lessons already render worked examples. These observations verify the old public routes, **not** that new text is live.

Test the existing release base plus only these three data paths: base parser and course audit, production build, public no-script desktop and mobile H1 and self-check, same-version signed-in progress preservation on disposable data, and a no-database-change rollback to base. **Isolated course-data preflight passed.** The original production `src/domain/learn/course.ts` and its 200-entry matrix parsed both sets of blobs using lockfile-pinned Zod 4.6.7 (tarball integrity verified), then audited each candidate independently and all three as a set under local Node 24.22.3. No structural or cross-course errors across these three candidates; 36 lessons and 108 checkpoint items retained. A deep equality check after stripping only explanation, exercise and worked-example fields passed for all three. Registry and strict validation of all 200 courses, the production-base Next.js build, runtime/browser check, live learner progress and deployment were not run. Neither this branch nor the data-only candidate was deployed here. Do not bundle the full PublicHeader into this option: its Currency component has a different blob and the full draft test does not prove compatibility with the live Header dependency set. A separately tested public-only amendment could follow. Keep 0140/0141, auth, billing, sitemap, programme imports and hosted provider changes out of this candidate.

The full M00–M15 release still needs distinct hosted Google OAuth, SMTP, payment test mode, rollback, migration verification and a safe release decision. This option is a way to test a small version of the work independently, not an approval to skip those gates or switch the production branch. No paid resources, other services, live DB writes, default branch changes or outside submissions were made.

## Exact candidate and server replay, 06 UTC

The isolated [candidate commit](https://github.com/VictorCyberDev/Providia-/commit/a19eb97a4822fdba04d9e9ec9d07a537a7fdde60) has one parent, the verified live base above. GitHub's object comparison confirms exactly the three planned JSON blobs, nothing else. No refs were moved and no workflow or deploy was triggered.

Three local React server render replays passed against the exact production route, Prose, Markdown, UI, progress and real Checkpoint JSX. React, React DOM, TypeScript and Scheduler tarballs matched the live lockfile's integrity hashes. Each route produced one H1, the same canonical, new expected ungraded text, native details and byte-identical old/new checkpoint markup. The replay checked no emitted script and a missing lesson branch; production Next.js boundaries, class merging, data/auth side, and JSON-LD presentation were stubbed. No authenticated progress or hosting evidence. Registry + all-course cross-audit, full build, desktop/mobile browser and rollback are still required.

<details><summary>Isolated replay source and inputs</summary>

Inputs are exact live/candidate course pairs and live source files: `Page.tsx` from `src/app/(web)/learn/[slug]/[lessonId]/page.tsx`; `Prose.tsx`, `Checkpoint.tsx`, `ui.tsx` from `src/components/learn/`; `progress.ts` from `src/domain/learn/`; `markdown.ts` from `src/lib/learn/`; JSON inputs 0–2 are the base and 5–7 the candidate, ordered as listed above. Run with the live lockfile package versions in a temporary directory and no service credentials.

```js
const assert=require('node:assert/strict'), ts=require('typescript'), fs=require('node:fs');
const React=require('react'), {renderToStaticMarkup}=require('react-dom/server');
const normal={
 '@/domain/learn/progress':'progress.ts','@/components/learn/Checkpoint':'Checkpoint.tsx','./Prose':'Prose.tsx','@/components/learn/Prose':'Prose.tsx','./ui':'ui.tsx','@/components/learn/ui':'ui.tsx','@/lib/learn/markdown':'markdown.ts',
};
const fixtures = [0,1,2,5,6,7].map(i=>JSON.parse(fs.readFileSync('input'+i+'.json','utf8')));
let source, afterCalls=0;
const noCall=()=>assert.fail('unexpected auth, DB, or scheduling call'); 
const stubs={
 'next/link':{__esModule:true,default:({children,...props})=>React.createElement('a',props,children)},
 'next/navigation':{notFound:()=>{throw new Error('synthetic next/not-found');}},
 'next/server':{after:()=>{afterCalls++;noCall();}},
 '@/lib/config':{SITE_URL:'https://providia.app'},
 '@/lib/cn':{cn:(...classes)=>classes.filter(Boolean).join(' ')},
 '@/components/web/JsonLd':{JsonLd:()=>null},
 '@/components/learn/LecturerPanel':{LecturerPanel:noCall},
 '@/lib/learn/page-data':{viewerFor:async()=>({kind:'out'})},
 '@/lib/learn/runtime':{learnDeps:noCall},
 '@/lib/learn/service':{checkpointViews:noCall},
 '@/lib/learn/source':{courseBySlug:slug=>source.find(c=>c.slug===slug)}
};
const cache={};
function mod(path){
 if(cache[path])return cache[path].exports;
 const module=cache[path]={exports:{}};
 const original=fs.readFileSync(path,'utf8');
 const out=ts.transpileModule(original,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},fileName:path,reportDiagnostics:true});
 assert.deepEqual(out.diagnostics??[],[]);
 new Function('require','module','exports',out.outputText)(key=>normal[key]?mod(normal[key]):stubs[key]?stubs[key]:require(key),module,module.exports);
 return module.exports;
}
const ids=['results-and-reflection','concessions-and-packages','final-audit-and-submission'];
const newText=[/6 of 8/, /₦100,000/, /22:15 WAT/];
const newTitles=[/Check an interview claim against a booking log/, /Build three offers with the same contribution/, /with a fictional midnight crossover/];
const checkpoint=x=>x.match(/<section[^>]*aria-labelledby="checkpoint"[^>]*>[\s\S]*?<\/section>/)?.[0]??x.match(/<h2[^>]*>Checkpoint<\/h2>[\s\S]*?<\/section>/)?.[0];
const {default:Page,generateMetadata}=mod('Page.tsx');
(async()=>{
 for(let i=0;i<3;i++){
  const slug=fixtures[i].slug,lessonId=ids[i],props={params:Promise.resolve({slug,lessonId}),searchParams:Promise.resolve({})};
  source=fixtures.slice(0,3);
  const old=renderToStaticMarkup(await Page(props));
  source=fixtures.slice(3);
  const fresh=renderToStaticMarkup(await Page(props)),meta=await generateMetadata(props);
  assert.equal(meta.alternates.canonical,'/learn/'+slug+'/'+lessonId);
  assert.equal((fresh.match(/<h1\b/g)||[]).length,1);
  assert.ok(fresh.includes('<details')&&fresh.includes('Check your own work')&&fresh.includes('It is not scored'));
  assert.match(fresh,newText[i]);assert.match(fresh,newTitles[i]);assert.doesNotMatch(old,newTitles[i]);
  assert.ok(checkpoint(old)?.length>500,'real checkpoint markup must be present');
  assert.equal(checkpoint(fresh),checkpoint(old));
  assert.doesNotMatch(fresh,/<script\b/);
  console.log(slug, 'public HTML, optional practice, canonical and matching original checkpoint passed');
 }
 await assert.rejects(Page({params:Promise.resolve({slug:fixtures[0].slug,lessonId:'example-not-real'}),searchParams:Promise.resolve({})}),/synthetic next\/not-found/);
 assert.equal(afterCalls,0);
 console.log('3 real production-source public lesson render replays passed; non-framework runtime stubs; no provider, browser or deploy.');
})().catch(e=>{console.error(e);process.exitCode=1;});
```
</details>
