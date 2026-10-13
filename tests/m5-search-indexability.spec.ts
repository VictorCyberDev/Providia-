import { expect, test } from "@playwright/test";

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

  test("links public related opportunities directly to evergreen programme canonicals", async ({ page }) => {
    await page.goto("/opportunities/african-climate-collaborative-phd-fellowships");
    const related = page.locator('#similar a[href^="/opportunities/"]');
    await expect(related.first()).toBeVisible();
    await expect(page.locator('#similar a[href^="/s/"]')).toHaveCount(0);
  });
});
