import { expect, test } from "@playwright/test";

const anfi = "/opportunities/all-nations-fellowship-international-scholarship";
const tka = "/opportunities/tka-solid-foundations-2027-nigerian-scholarship";

test.use({ javaScriptEnabled: false });

test("ANFI retains its self-canonical article and official route with corrected public facts", async ({ page, baseURL }) => {
  expect((await page.goto(anfi))?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(anfi, baseURL).href);
  await expect(page.getByRole("main").getByText("Funding details not confirmed")).toBeVisible();
  await expect(page.getByRole("main").getByText(/select Apply NOW/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/describes help with school fees/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/referees get a form by email/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/listed email is for questions/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/15 January 2027/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "View official provider page" }).first()).toHaveAttribute("href", "https://www.allnationsfi.com/scholarship/");
  await expect(page.getByRole("main")).not.toContainText(/living expenses|@gmail\.com|across Africa|full ride/i);
});

test("the sponsor-closed TKA cycle is absent from real programme sitemap children", async ({ page, request, baseURL }) => {
  const res = await page.goto(tka);
  expect(res?.status()).toBe(404);
  const root = await request.get("/sitemap.xml");
  expect(root.ok()).toBe(true);
  const rootXml = await root.text();
  expect(rootXml).toContain("<sitemapindex");
  const children = [...rootXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]))
    .filter((url) => /^\/sitemaps\/(?:programmes-|entities\/programme-)/.test(url.pathname));
  expect(children.length).toBeGreaterThan(0);
  const files: string[] = [];
  for (const child of children) {
    expect(child.origin).toBe(new URL(baseURL!).origin);
    const file = await request.get(child.href);
    expect(file.ok()).toBe(true);
    const xml = await file.text();
    expect(xml).toContain("<urlset");
    files.push(xml);
  }
  expect(files.join("\n")).not.toContain(tka);
  expect(files.join("\n")).toContain(anfi);
});
