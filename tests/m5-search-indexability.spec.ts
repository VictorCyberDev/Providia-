import { expect, test } from "@playwright/test";
import { getOpportunities, type Opportunity } from "../src/data";
import { searchOpportunities } from "../src/lib/search/opportunity-search";
import { selectProgrammeCycle } from "../src/lib/search/taxonomy";

const source = getOpportunities()[0];
if (!source) throw new Error("Search acceptance requires an opportunity fixture");
const unverified: Opportunity = {
  ...source,
  id: "test-unverified-cycle",
  slug: "test-unverified",
  trust: "unverified",
  deadline: "2027-01-01",
  domain: {
    providerId: "test-provider",
    providerSlug: "test-provider",
    programmeId: "test-programme",
    programmeSlug: "test-programme",
    cycleId: "test-unverified-cycle",
    cycleKey: "2027",
    kind: "scholarship",
    legacySlug: "test-unverified",
  },
};
const verified: Opportunity = {
  ...unverified,
  id: "test-verified-cycle",
  slug: "test-verified",
  trust: "verified",
  deadline: "2027-02-01",
  domain: { ...unverified.domain!, cycleId: "test-verified-cycle", legacySlug: "test-verified" },
};

test.describe("M5 scholarship search indexability", () => {
  test("keeps the curated scholarship hub indexable", async ({ page }) => {
    await page.goto("/scholarships");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scholarships$/);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });

  test("keeps internal text search out of the index and collapses its canonical", async ({ page }) => {
    await page.goto("/scholarships?q=engineering");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scholarships$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("engineering", { ignoreCase: true });
  });

  test("keeps parameter combinations out of the index instead of creating combinatorial SEO pages", async ({ page }) => {
    await page.goto("/scholarships?nationality=NG&study=GB");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scholarships$/);
  });

  test("programme cycle resolution prefers a verified cycle over an older unverified cycle", () => {
    const selected = selectProgrammeCycle([unverified, verified], "2026-12-23");
    expect(selected?.slug).toBe("test-verified");
  });

  test("public search returns verified programmes and excludes unverified records", () => {
    const result = searchOpportunities([unverified, verified], {}, "2026-12-23");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.slug).toBe("test-verified");
  });

  test("related links on verified pages use evergreen programme canonicals", async ({ page, request }) => {
    const response = await request.get("/sitemaps/programmes-1.xml");
    expect(response.ok()).toBe(true);
    const body = await response.text();
    const paths = [...body.matchAll(/<loc>https?:\/\/[^<]+(\/opportunities\/[^<]+)<\/loc>/g)].map((m) => m[1]!);
    if (!paths.length) test.skip(true, "No verified programme URLs in the current test inventory");
    let found = false;
    for (const path of paths.slice(0, 30)) {
      await page.goto(path);
      const related = page.locator('#similar a[href^="/opportunities/"]');
      if (await related.count()) {
        await expect(related.first()).toBeVisible();
        await expect(page.locator('#similar a[href^="/s/"]')).toHaveCount(0);
        found = true;
        break;
      }
    }
    if (!found) test.skip(true, "No verified programme in the current test inventory has a related opportunity");
  });
});
