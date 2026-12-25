import { expect, test } from "@playwright/test";
import { getOpportunities, type Funding, type Opportunity } from "../src/data";
import { kindOfOpportunity } from "../src/lib/search/taxonomy";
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

const rolling: Opportunity = {
  ...verified,
  id: "test-rolling-cycle",
  slug: "test-rolling",
  deadline: "",
  deadlineUnconfirmed: false,
  rollingIntake: true,
  domain: { ...verified.domain!, cycleId: "test-rolling-cycle", cycleKey: "rolling", legacySlug: "test-rolling" },
};
const unverifiedRolling: Opportunity = {
  ...rolling,
  id: "test-unverified-rolling-cycle",
  slug: "test-unverified-rolling",
  trust: "unverified",
  domain: { ...rolling.domain!, cycleId: "test-unverified-rolling-cycle", legacySlug: "test-unverified-rolling" },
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

  test("public search includes only explicitly confirmed rolling intakes without a deadline", () => {
    const rolling: Opportunity = {
      ...verified,
      id: "test-rolling-cycle",
      slug: "test-rolling",
      deadline: "",
      rollingIntake: true,
      domain: { ...verified.domain!, programmeId: "test-rolling-programme", programmeSlug: "test-rolling", cycleId: "test-rolling-cycle" },
    };
    const missingDate: Opportunity = {
      ...verified,
      id: "test-missing-date-cycle",
      slug: "test-missing-date",
      deadline: "",
      rollingIntake: false,
      domain: { ...verified.domain!, programmeId: "test-missing-date-programme", programmeSlug: "test-missing-date", cycleId: "test-missing-date-cycle" },
    };
    const result = searchOpportunities([rolling, missingDate], {}, "2026-12-23");
    expect(result.items.map((item) => item.slug)).toEqual(["test-rolling"]);
  });

  test("a verified rolling opportunity remains open without an invented deadline", () => {
    const selected = selectProgrammeCycle([rolling], "2026-12-23");
    expect(selected?.slug).toBe("test-rolling");
    expect(searchOpportunities([rolling], {}, "2026-12-23").items.map((item) => item.slug)).toContain("test-rolling");
  });

  test("an unverified rolling record is not returned by public search", () => {
    expect(searchOpportunities([unverifiedRolling], {}, "2026-12-23").items).toHaveLength(0);
  });

  test("the official domain kind takes precedence over a conflicting legacy type", () => {
    const conflict = { ...verified, type: "internship" as const, domain: { ...verified.domain!, kind: "scholarship" as const } };
    expect(kindOfOpportunity(conflict)).toBe("scholarship");
  });

  test("unknown funding is not exposed as a funding filter value", () => {
    const unknownFunding = { ...verified, funding: "unknown" as Funding };
    const result = searchOpportunities([unknownFunding], {}, "2026-12-23");
    expect(result.facets.funding.map((item) => item.value)).not.toContain("unknown");
  });

  test("non-monetary support is a supported search filter", () => {
    const nonMonetary = { ...verified, funding: "non_monetary" as Funding };
    const result = searchOpportunities([nonMonetary], { funding: "non_monetary" }, "2026-12-23");
    expect(result.items).toHaveLength(1);
  });

  test("the global opportunity search is noindex and exposes non-scholarship types", async ({ page }) => {
    await page.goto("/opportunities/search");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/opportunities$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Search all opportunities");
    await expect(page.locator('#op-kind option[value="training"]')).toHaveCount(1);
    await expect(page.locator('#op-kind option[value="job"]')).toHaveCount(1);
  });

  test("the scholarship hub does not offer training as a scholarship type", async ({ page }) => {
    await page.goto("/scholarships");
    await expect(page.locator('#hub-kind option[value="training"]')).toHaveCount(0);
  });

  test("a provider profile with no verified programmes remains available but noindex", async ({ page }) => {
    const response = await page.goto("/providers/technovation");
    expect(response?.status()).toBe(200);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.getByText(/No programmes from this organiser have passed/i)).toBeVisible();
  });

  test("related links on verified pages use evergreen programme canonicals", async ({ page, request }) => {
    const response = await request.get("/sitemaps/programmes-1.xml");
    if (response.status() === 404) test.skip(true, "No strictly verified programme pages are available in this test environment");
    expect(response.ok()).toBe(true);
    const body = await response.text();
    const paths = [...body.matchAll(/<loc>https?:\/\/[^<]+(\/opportunities\/[^<]+)<\/loc>/g)].map((m) => m[1]!);
    if (!paths.length) test.skip(true, "No verified programme URLs in the current test inventory");
    let found = false;
    for (const path of paths.slice(0, 10)) {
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
