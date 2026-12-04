"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_MODULE || "playwright-core");
const html=process.env.FACILITATOR_HTML_BASE64
 ? Buffer.from(process.env.FACILITATOR_HTML_BASE64,"base64").toString("utf8")
 : fs.readFileSync(require("node:path").join(__dirname,"facilitator-rehearsal.html"),"utf8");
const button=(page,key)=>page.locator(`button[data-event="${key}"]`);
async function keyActivate(page,loc,key="Enter"){
 await loc.focus();
 assert.equal(await loc.evaluate(el=>el===document.activeElement),true);
 await page.keyboard.press(key);
}
async function verifyNoOutput(page){
 assert.doesNotMatch(await page.getByRole("status").textContent(),/Attempts:/i);
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_HEADLESS_PATH,headless:true,args:["--disable-dev-shm-usage"]});
 console.log("Chromium",browser.version());
 let scenarios=0;
 try{
  for(const width of [320,390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:800},hasTouch:width<500});
   const attempted=[];
   await ctx.route("**/*",route=>{attempted.push(route.request().url());return route.abort();});
   const page=await ctx.newPage();
   const failures=[];page.on("pageerror",e=>failures.push(e.message));
   const open=async()=>{await page.goto('about:blank');await page.setContent(html);assert.equal(await page.locator("h1").count(),1);};
   const start=async()=>{await keyActivate(page,button(page,"grant"));await keyActivate(page,button(page,"sample"));};
   const finish=async()=>keyActivate(page,button(page,"finish"));
   await open();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.equal(await page.locator("form").count(),0);
   assert.equal(await page.locator("textarea,input:not([type=checkbox])").count(),0);
   await page.keyboard.press("Tab");assert.equal(await page.locator(":focus").getAttribute("data-event"),"grant");
   await page.keyboard.press("Tab");assert.equal(await page.locator(":focus").getAttribute("data-event"),"reject");
   assert.equal(await button(page,"sample").isDisabled(),true);
   await keyActivate(page,button(page,"reject"),"Space");await verifyNoOutput(page);
   assert.equal(await button(page,"grant").isDisabled(),true);scenarios++;
   await open();await start();
   await keyActivate(page,page.locator("summary"),"Space");
   assert.equal(await page.locator("details").evaluate(el=>el.open),true);
   assert.equal(await button(page,"acknowledge").isDisabled(),true);
   await finish();assert.equal(await page.getByRole("status").textContent(),"Attempts: 1. Self-attested passes: 0.");scenarios++;
   await open();await start();
   const checks=page.getByRole("checkbox");
   for(let i=0;i<4;i++)await keyActivate(page,checks.nth(i),"Space");
   await verifyNoOutput(page);
   await keyActivate(page,button(page,"acknowledge"));
   await verifyNoOutput(page);
   await finish();assert.equal(await page.getByRole("status").textContent(),"Attempts: 1. Self-attested passes: 1.");
   assert.equal(await button(page,"finish").isDisabled(),true);
   await keyActivate(page,button(page,"withdraw"));await verifyNoOutput(page);
   assert.equal(await page.getByRole("status").textContent(),"No tally retained.");scenarios++;
   await open();await start();
   for(let i=0;i<4;i++)await keyActivate(page,checks.nth(i),"Space");
   await keyActivate(page,button(page,"acknowledge"));
   await keyActivate(page,checks.nth(0),"Space");
   assert.equal(await button(page,"acknowledge").isDisabled(),true);
   await finish();assert.equal(await page.getByRole("status").textContent(),"Attempts: 1. Self-attested passes: 0.");scenarios++;
   await open();await start();
   await keyActivate(page,button(page,"withdraw"));await verifyNoOutput(page);
   assert.equal(await button(page,"grant").isDisabled(),true);scenarios++;
   await open();await start();
   assert.equal(await button(page,"sample").isDisabled(),true);
   await open();assert.equal(await page.getByRole("status").textContent(),"No tally has been recorded.");
   assert.equal(await button(page,"sample").isDisabled(),true);scenarios++;
   assert.deepEqual(attempted,[]);assert.deepEqual(failures,[]);
   await ctx.close();console.log(width+"px: six keyboard scenarios passed; zero requests or page errors");
  }
  const noJs=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:700}});
  const page=await noJs.newPage();await page.goto('data:text/html;base64,'+Buffer.from(html).toString('base64'));
  assert.equal(await page.getByText("The tally requires JavaScript.",{exact:false}).isVisible(),true);
  assert.equal(await page.locator("#controls").isVisible(),false);
  await noJs.close();scenarios++;
 } finally {await browser.close();}
 console.log(scenarios+" actual Chromium scenarios passed");
})().catch(e=>{console.error(e);process.exitCode=1});
