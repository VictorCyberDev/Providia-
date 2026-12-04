import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const slugs = [
  "commonwealth-shared-scholarship-2027",
  "erasmus-mundus-scholarships-2027",
  "scholarships-without-ielts-2027",
  "stipendium-hungaricum-2027-2028",
  "mastercard-foundation-scholarships-2027",
  "full-ride-usa-scholarships-2027",
  "fully-funded-scholarships-african-students-2027",
  "scholarships-with-low-gpa-2027",
  "eth-zurich-esop-scholarship-2027",
] as const;

test.describe("SEO 2027 browser release acceptance", () => {
  for (const slug of slugs) {
    test(`guide ${slug}: content, canonical, sources and signup journey`, async ({ page }) => {
      const response = await page.goto(`/guides/${slug}`, { waitUntil: "domcontentloaded" });
      expect(response?.status(), slug).toBe(200);
      const article = page.locator("article").first();
      await expect(article.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(article.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(article.locator("section").first()).toBeVisible();
      const canon = page.locator('link[rel="canonical"]');
      await expect(canon).toHaveAttribute("href", new RegExp(`/guides/${slug}$`));
      const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
      expect(jsonLd.some((v) => v.includes('"@type":"Article"')), slug).toBeTruthy();
      const sourceBlock = article.getByRole("heading", { name: "Official sources and verification" });
      await expect(sourceBlock).toBeVisible();
      await expect(article.locator('a[href^="https://"]').first()).toBeVisible();
      // An internal guide link must not overwrite the visitor's acquisition source.
      const signup = article.getByRole("complementary", { name: "Personalize your scholarship search" }).locator('a[href="/signup"]');
      await expect(signup.first()).toBeVisible();
      expect(await signup.count()).toBeGreaterThanOrEqual(3);
      await expect(article.locator('a[href^="/signup?utm_source=seo"]')).toHaveCount(0);
      await expect(article.getByRole("link", { name: "Browse without signing up" }).first()).toBeVisible();
    });
  }

  test("ETH deadline is explicitly before noon, with no contradictory midnight claim", async ({ page }) => {
    await page.goto("/guides/eth-zurich-esop-scholarship-2027");
    await expect(page.getByText(/autumn 2027 applications closed/i)).toBeVisible();
    const body = await page.locator("article").innerText();
    expect(body).toMatch(/30 November 2026[^.]*11:59 a\.m\. CET/);
    expect(body).not.toMatch(/30 November 2026[^\n]*23:59/);
  });

  test("Hungary guide is an honest preparation guide and not an open-application claim", async ({ page }) => {
    await page.goto("/guides/stipendium-hungaricum-2027-2028");
    await expect(page.getByText(/2027\/28 announced as opening soon/i)).toBeVisible();
  });

  test("canonical closing-soon page retains sitemap eligibility and a real deadline calendar", async ({ page }) => {
    const res = await page.goto("/scholarships/for/closing-soon", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Scholarship deadlines");
    await expect(page.getByRole("heading", { name: "2027-entry application milestones from official sources" })).toBeVisible();
    await expect(page.getByRole("table").first()).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scholarships\/for\/closing-soon$/);
    const robots = page.locator('meta[name="robots"]');
    // When metadata is indexable, Next.js may omit the robots meta tag entirely.
    if (await robots.count()) {
      await expect(robots).not.toHaveAttribute("content", /noindex/i);
    }
  });

  test("guides are discoverable from the index and the XML sitemap", async ({ page, request }) => {
    const response = await page.goto("/guides");
    expect(response?.status()).toBe(200);
    for (const slug of slugs) {
      await expect(page.locator(`a[href="/guides/${slug}"]`)).toHaveCount(1);
    }
    const xml = await request.get("/sitemaps/core.xml");
    expect(xml.status()).toBe(200);
    const text = await xml.text();
    for (const slug of slugs) expect(text, slug).toContain(`/guides/${slug}`);
  });

  test("the guide signup opens the free account screen without a fabricated source", async ({ page }) => {
    await page.goto("/guides/commonwealth-shared-scholarship-2027");
    await page.getByRole("complementary", { name: "Personalize your scholarship search" }).locator('a[href="/signup"]').first().click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  });

  test("existing Erasmus and Mastercard news content links to its corresponding deep guide", async ({ page }) => {
    for (const [news, guide] of [
      ["erasmus-mundus-scholarships-2027-application-window", "erasmus-mundus-scholarships-2027"],
      ["mastercard-foundation-scholarships-africa-open-2026", "mastercard-foundation-scholarships-2027"]
    ]) {
      const response = await page.goto(`/newsroom/${news}`);
      if (response?.status() === 404) {
        // Newsroom content is Supabase-backed. CI deliberately runs without production credentials.
        // The code path is still checked; the published article is verified after deploying.
        const newsroomSource = readFileSync("src/app/(web)/newsroom/[slug]/page.tsx", "utf8");
        expect(newsroomSource).toContain(`"${news}"`);
        expect(newsroomSource).toContain(`href: "/guides/${guide}"`);
        continue;
      }
      expect(response?.status()).toBe(200);
      await expect(page.locator(`a[href="/guides/${guide}"]`)).toBeVisible();
    }
  });
});