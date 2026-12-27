import { expect, test } from "@playwright/test";
import { getOpportunities } from "../src/data";
import { programmeCanonicalPath } from "../src/lib/search";

const sample = getOpportunities().find((opportunity) => opportunity.trust === "unverified");
if (!sample) throw new Error("M5 acceptance requires at least one public opportunity");
const canonicalPath = programmeCanonicalPath(sample);

test.describe("M5 evergreen URL and sitemap acceptance", () => {
  test("the shared deadline date is current rather than frozen at build time", async ({ page }) => {
    await page.goto("/opportunities");
    const renderedToday = await page.evaluate(() => (window as Window & { __PV_TODAY?: string }).__PV_TODAY);
    expect(renderedToday).toBe(new Date().toISOString().slice(0, 10));
  });

  test("legacy cycle URL is a permanent compatibility redirect", async ({ request }) => {
    const response = await request.get(`/s/${sample.slug}`, { maxRedirects: 0 });
    expect([301, 308]).toContain(response.status());
    expect(response.headers().location).toContain(canonicalPath);
  });

  test("an unverified programme URL keeps its canonical but is noindex", async ({ page }) => {
    await page.goto(canonicalPath);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${canonicalPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("rechecking this opportunity", { ignoreCase: true });
  });

  test("robots advertises only the flat /sitemap.xml", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.ok()).toBe(true);
    const body = await response.text();
    const lines = body.split(/\r?\n/).filter((line) => /^sitemap:/i.test(line));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/\/sitemap\.xml$/);
    expect(body).not.toContain("/sitemaps/");
  });

  test("programme sitemap excludes unverified URLs and faceted URLs", async ({ request }) => {
    const response = await request.get("/sitemaps/programmes-1.xml");
    if (response.status() === 404) {
      const sitemap = await request.get("/sitemap.xml");
      expect(sitemap.ok()).toBe(true);
      expect(await sitemap.text()).not.toContain("programmes-1.xml");
      return;
    }
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("application/xml");
    const body = await response.text();
    expect(body).not.toContain(canonicalPath);
    expect(body).not.toContain("?<");
    expect(body).not.toContain("/s/");
  });
});
