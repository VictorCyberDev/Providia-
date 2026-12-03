const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    for (const width of [320, 390, 1280]) {
      const c=await browser.newContext({javaScriptEnabled: false, viewport: {width,height:800}});
      const seen=[]; const page=await c.newPage();page.on("request",r=>seen.push(r.url()));
      await page.goto(pathToFileURL(path.resolve("docs/providia-3/editorial/fixtures/m06-accessible-campus-workbooks/schedule-rev1.html")).href);
      const table=page.getByRole("table",{name:"Four public campus-clinic sessions"});
      const region=page.getByRole("region",{name:"Scrollable clinic schedule"});
      assert.equal(await table.getByRole("columnheader").count(),6);
      assert.equal(await table.getByRole("rowheader").count(),4);
      assert.equal(await table.getByRole("row").count(),5);
      assert.match(await table.getByRole("row",{name:/BW-04/}).innerText(),/Cancelled[\s\S]*Do not attend/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth));
      await page.keyboard.press("Tab");
      assert.match(await page.evaluate(()=>document.activeElement.textContent), /plain-text copy/);
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("aria-label")),"Scrollable clinic schedule");
      const overflow=await region.evaluate(e=>e.scrollWidth>e.clientWidth);
      assert.equal(overflow,width<400);
      if (overflow) {
        const before = await region.evaluate(e=>e.scrollLeft);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        let after = before;
        for (let n = 0; n < 10 && after <= before; n++) {
          await new Promise(resolve=>setTimeout(resolve,100));
          after = await region.evaluate(e=>e.scrollLeft);
        }
        console.log(JSON.stringify({width,scrollBefore:before,scrollAfterThreeKeys:after}));
        assert.ok(after > before, "Horizontal keyboard navigation did not move this focused region.");
      }
      await page.screenshot({path:path.join("/tmp/providia-workbook-evidence", width + ".png"),fullPage:true});
      await page.keyboard.press("Shift+Tab");
      await Promise.all([page.waitForURL(/schedule-rev1\.txt$/),page.keyboard.press("Enter")]);
      assert.match((await page.locator("body").innerText()),/BW-02/);
      assert.equal(seen.filter(url=>!url.startsWith("file:")).length,0);
      console.log(width+" PASS table semantics, no page-wide horizontal scroll, keyboard region and plain text fallback, zero external loads");
      await c.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});