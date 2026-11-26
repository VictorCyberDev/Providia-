import { expect, test } from "@playwright/test";

test("all 350 university preparation records are visible and searchable", async({page})=>{
  await page.goto("/university-document-templates");
  await expect(page.getByRole("heading",{name:/350 universities/i})).toBeVisible();
  await expect(page.locator('[data-testid="global-document-universities"] > li')).toHaveCount(350);
  await expect(page.getByRole("status")).toContainText("0 official international letterheads authorized");
  await page.getByRole("combobox",{name:"Filter by country"}).selectOption("GH");
  await expect(page.locator('[data-testid="global-document-universities"] > li')).toHaveCount(35);
  await page.getByRole("searchbox",{name:"Search universities"}).fill("University of Ghana");
  await expect(page.locator('[data-testid="global-document-universities"] > li')).toHaveCount(1);
  await expect(page.getByText("Not university-issued stationery",{exact:false})).toBeVisible();
});

test("a university-specific draft link preloads its name in the free tool",async({page})=>{
  await page.goto("/university-document-templates");
  await page.getByRole("searchbox",{name:"Search universities"}).fill("University of Ghana");
  await page.getByRole("link",{name:"Prepare free draft"}).click();
  await expect(page).toHaveURL(/\/tools\/scholarship-recommendation-letter\?school=University%20of%20Ghana/);
  await expect(page.getByLabel("University or organisation")).toHaveValue("University of Ghana");
  await expect(page.getByText("never creates an official university letterhead",{exact:false})).toBeVisible();
});

test("directory has no fake school-crest assets or university-issued graphics",async({page})=>{
  await page.goto("/university-document-templates");
  await expect(page.locator('img[src*="crest"],img[src*="logo"]')).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Institution website"}).first()).toHaveAttribute("rel","noopener noreferrer");
});

test("directory appears in public core sitemap and retains canonicals",async({request,page})=>{
  const res=await request.get("/sitemaps/core.xml");
  expect(res.ok()).toBeTruthy();
  expect(await res.text()).toContain("https://providia.app/university-document-templates");
  await page.goto("/university-document-templates");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href","https://providia.app/university-document-templates");
});
