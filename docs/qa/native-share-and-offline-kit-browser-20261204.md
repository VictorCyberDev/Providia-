# Browser proof: public scholarship share and offline Paths sample

No hosted environment, app account, provider contact, payment or deployment was used.

- **Native scholarship share**: exact `9ea66b813b19f6dd4fb3cdbe348605175024f6e6` standalone CanonicalScholarshipShare source rendered and hydrated in a real mobile-sized Linux Chromium 158.0.8127.0 using Playwright Core 1.63.0 and lock-pinned React. Native details exposes the exact untagged public input without hydration. On tested hydrated touch taps with the Share platform shim, only URL is passed, user activation is true, a concurrent second tap makes no second call, resolving does not claim receipt, and cancellation preserves copy. Clipboard shim proves the exact same URL and truthful status. No runtime errors. Network requests disabled in the fixture. This is real browser markup and touch dispatch, but mocked Web Share and clipboard, no full Next/Tailwind page or real OS picker.
- **Free Paths workbook**: exact `07273b47dd602717aa0d7a679b07b51bdd02b5db` `docs/providia-3/paths-pilots/FREELANCER_STARTER_KIT_CHANGE_REQUEST_SAMPLE.html` no-JS browser 320, 390 and 1280 CSS px showed one heading, no horizontal scroll, no form, and native Tab focus answer field then disclosure; Space opens the model. Printed with model explicitly opened into two A4 pages, extracted title, correct one-hour difference and no-account/purchase notice. This does not prove screenreader or learner use, print of the separate opt-in prototype, or sale/activation. No user data or workbook answer entered.
- Browser setup used the normal public npm packages with matching metadata and integrity; the [Sparticuz Chromium source documentation](https://github.com/Sparticuz/chromium/blob/master/README.md) describes its Linux headless shell. Registry-resolved @sparticuz/chromium 158.0.0 and locked Playwright pulled to a temporary directory; no project dependencies changed. The Chrome version differs from GitHub's Playwright Chromium 153, so this is additional, not interchangeable evidence.

<details><summary>Reproduction harness</summary>

Install the integrity-verified packages above in an isolated temporary directory; the React/React DOM/TypeScript/Scheduler imports use the prior release's locked copies. Save the exact component as `CanonicalScholarshipShare.tsx`, the exact offline HTML as `kit.html`, and extract the browser headless shell from the package's `bin/chromium.br`. First run bundle-share.cjs, then real-browser.cjs below. Check print text with `pdftotext` and inspect page size with `pdfinfo`.

```js
const {readFileSync,writeFileSync}=require('node:fs');
const root='/tmp/providia-0505-analysis/node_modules/';
const ts=require(root+'typescript'), React=require(root+'react'), dom=require(root+'react-dom/server');
const {createRequire}=require('node:module'), loaders=createRequire(root+'react/package.json');
const code=ts.transpileModule(readFileSync('CanonicalScholarshipShare.tsx','utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const moduleData={exports:{}};
new Function('require','module','exports',code)(loaders,moduleData,moduleData.exports);
const url='https://providia.app/opportunities/offline-browser-proof';
const html=dom.renderToString(React.createElement(moduleData.exports.CanonicalScholarshipShare,{url}));
const map=Object.fromEntries(Object.entries({
 'react':'react/cjs/react.production.js','react/jsx-runtime':'react/cjs/react-jsx-runtime.production.js','react-dom':'react-dom/cjs/react-dom.production.js','react-dom/client':'react-dom/cjs/react-dom-client.production.js','scheduler':'scheduler/cjs/scheduler.production.js','component':null
}).map(([k,v])=>[k,v?readFileSync(root+v,'utf8'):code]));
writeFileSync('share.html','<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Isolated component QA</title><div id="root">'+html+'</div></html>');
writeFileSync('bundle.js',`(()=>{const files={${Object.entries(map).map(([k,v])=>JSON.stringify(k)+': function(require,module,exports){'+v+'\n}').join(',')}};const cache={};function req(k){if(!files[k])throw Error('unknown '+k);if(!cache[k]){const m={exports:{}};cache[k]=m;files[k](req,m,m.exports);}return cache[k].exports;}req('react-dom/client').hydrateRoot(document.getElementById('root'),req('react').createElement(req('component').CanonicalScholarshipShare,{url:${JSON.stringify(url)}}));})();`);
const {chromium}=require('playwright-core'),{readFileSync}=require('node:fs'), assert=require('node:assert/strict');
const url='https://providia.app/opportunities/offline-browser-proof';
const harden=c=>c.route('**/*',r=>r.abort());
(async()=>{
 const b=await chromium.launch({executablePath:process.cwd()+'/headless-shell', headless:true,args:['--disable-dev-shm-usage']});
 try {
  for (const width of [320,390,1280]){
   const ctx=await b.newContext({javaScriptEnabled:false,viewport:{width,height:750}}); await harden(ctx);
   const p=await ctx.newPage();await p.setContent(readFileSync('kit.html','utf8'));
   assert.equal(await p.locator('h1').innerText(),'Keep Friday delivery on track');
   assert.equal(await p.locator('form').count(),0);
   await p.keyboard.press('Tab');assert.equal(await p.locator(':focus').getAttribute('id'),'reply');
   await p.keyboard.press('Tab');assert.match(await p.locator(':focus').innerText(),/Open the model answer/);
   assert.equal(await p.locator('details').getAttribute('open'),null);
   await p.keyboard.press('Space');assert.notEqual(await p.locator('details').getAttribute('open'),null);
   assert.ok(await p.getByText('Time check:',{exact:true}).isVisible());
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(width===1280)await p.pdf({path:'kit-print.pdf',format:'A4',margin:{top:'12mm',left:'12mm',bottom:'12mm',right:'12mm'}});
   await ctx.close(); console.log('offline worksheet keyboard, no script, no horizontal overflow: '+width+'px');
  }
  const html=readFileSync('share.html','utf8'),js=readFileSync('bundle.js','utf8'); const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await harden(ctx);
  const p=await ctx.newPage(); const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.setContent(html);
  await p.locator('summary').click();
  assert.equal(await p.getByLabel('Public scholarship link').inputValue(),url);
  assert.equal(await p.getByRole('button').count(),0);
  await p.evaluate(()=>{
   window.calls=[];window.mode='pending';window.copies=[];
   Object.defineProperties(navigator, {
    canShare:{configurable:true,value:x=>typeof x.url==='string'},
    share:{configurable:true,value:x=>{
     window.calls.push({keys:Object.keys(x),url:x.url,active:navigator.userActivation.isActive});
     if(window.mode==='reject')return Promise.reject(new DOMException('Synthetic cancel','AbortError'));
     return new Promise(r=>{window.finishShare=r;});
    }},
    clipboard:{configurable:true,value:{writeText:async x=>window.copies.push(x)}}
   });
  });
  await p.addScriptTag({content:js});const share=p.getByRole('button',{name:'Share with your apps'});
  await share.waitFor();
  await share.tap();await share.tap();
  assert.deepEqual(await p.evaluate(()=>window.calls),[{keys:['url'],url,active:true}]);
  await p.evaluate(()=>window.finishShare());
  assert.equal(await p.getByRole('status').textContent(),'');
  await p.evaluate(()=>{window.mode='reject'});
  await share.tap();await p.getByText('Link sharing did not complete.',{exact:false}).waitFor();
  await p.getByRole('button',{name:'Copy link'}).tap();
  await p.getByText('Link copied.',{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>window.copies),[url]);
  assert.deepEqual(errors,[]);
  await ctx.close();console.log('mobile real Chromium hydration and browser user gesture; only platform share/copy mocked');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
```
</details>
