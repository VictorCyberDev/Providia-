import { expect, test } from "@playwright/test";
test("recommendation hub, country guides and official-source scholarship pages serve useful HTML",async({page})=>{
 await page.goto("/recommendation-letters");
 await expect(page.getByRole("heading",{name:/Get your scholarship recommendation ready/i})).toBeVisible();
 await expect(page.getByRole("link",{name:"India",exact:true})).toBeVisible();
 await page.goto("/recommendation-letters/ghana");
 await expect(page.getByRole("heading",{name:/students in Ghana/i})).toBeVisible();
 await expect(page.getByRole("link",{name:"University of Ghana"})).toBeVisible();
 await page.goto("/scholarship-references/chevening");
 await expect(page.getByText(/official letterhead is not necessary/i)).toBeVisible();
 await expect(page.getByRole("link",{name:/Verify current instructions/i})).toHaveAttribute("href",/chevening.org/);
});
test("ten featured universities are indexable; non-featured profiles have noindex",async({page})=>{
 await page.goto("/universities/gh/university-of-ghana/recommendation-letter");
 await expect(page.getByRole("heading",{name:/University of Ghana students/i})).toBeVisible();
 await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
 await page.goto("/universities/gh/kwame-nkrumah-university-of-science-and-technology/recommendation-letter");
 await expect(page.getByRole("heading",{name:/Kwame Nkrumah/i})).toBeVisible();
 await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content",/noindex/);
});
test("free referee tool has functional request and evidence modes with no official impersonation",async({page})=>{
 await page.goto("/tools/scholarship-recommendation-letter?school=University%20of%20Ghana");
 const cookieChoices=page.getByRole("region",{name:"Cookie choices"});
 const rejectCookies=cookieChoices.getByRole("button",{name:"Reject all"});
 await rejectCookies.waitFor({state:"visible",timeout:10000}).catch(()=>{});
 if(await rejectCookies.isVisible().catch(()=>false)) await rejectCookies.click();
 await expect(page.getByRole("heading",{name:/Scholarship recommendation request & referee brief generator/i})).toBeVisible();
 const school=page.getByLabel("University or organisation");await expect(school).toHaveValue("University of Ghana");
 await page.getByLabel("Your name").fill("Ama Boateng");
 await page.getByLabel("Scholarship or programme").fill("Chevening");
 const preview=page.getByTestId("referee-tool-preview");
 await expect(preview).toContainText("Ama Boateng");
 await expect(preview).toContainText("Chevening");
 await page.getByLabel("Evidence briefing").check();
 await expect(preview).toContainText("UNOFFICIAL STUDENT EVIDENCE BRIEF");
 await expect(preview).toContainText("Not issued, signed, or endorsed by a university.");
 await expect(page.getByRole("link",{name:/Create free account to continue/i})).toHaveAttribute("href","/signup");
});
test("indexed recommendations are discoverable in canonical sitemap without noindex duplicates",async({request})=>{
 const core=await request.get("/sitemaps/core.xml");expect(core.ok()).toBeTruthy();
 const xml=await core.text();
 const paths=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match)=>new URL(match[1]!).pathname);
 expect(paths).toContain("/recommendation-letters");
 expect(paths).toContain("/universities/gh/university-of-ghana/recommendation-letter");
 expect(paths).not.toContain("/universities/gh/kwame-nkrumah-university-of-science-and-technology/recommendation-letter");
});
test("print-to-PDF keeps unofficial referee note, desktop only",async({page,isMobile})=>{
 test.skip(isMobile,"Chromium mobile screenshot path separately validated; PDF is desktop browser print");
 await page.goto("/tools/scholarship-recommendation-letter");
 const cookieChoices=page.getByRole("region",{name:"Cookie choices"});
 const rejectCookies=cookieChoices.getByRole("button",{name:"Reject all"});
 await rejectCookies.waitFor({state:"visible",timeout:10000}).catch(()=>{});
 if(await rejectCookies.isVisible().catch(()=>false)) await rejectCookies.click();
 await page.getByLabel("Evidence briefing").check();
 await page.getByLabel("Your name").fill("Student Test");
 await page.emulateMedia({media:"print"});
 const printable=page.locator("[data-referee-preview]");
 await expect(printable.getByText(/Unofficial personal preparation material/)).toBeVisible();
 const output=await page.pdf({format:"A4",printBackground:true});
 expect(output.subarray(0,5).toString()).toBe("%PDF-");
});
test("anonymous requests cannot read the restricted acquisition dashboard",async({request})=>{
 const response=await request.get("/api/admin/recommendation-seo");
 expect([401,403,503]).toContain(response.status());
});
