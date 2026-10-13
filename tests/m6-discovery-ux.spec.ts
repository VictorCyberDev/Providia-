import { expect, test } from "@playwright/test";

test.describe("M6 discovery UX and initial acquisition", () => {
  test("exposes M5 deterministic facets without creating a new indexable filter surface", async ({ page }) => {
    await page.goto("/scholarships?level=postgraduate&field=engineering&funding=full&kind=scholarship");

    await expect(page.getByLabel("Study level")).toHaveValue("postgraduate");
    await expect(page.getByLabel("Field", { exact: true })).toHaveValue("engineering");
    await expect(page.getByLabel("Funding", { exact: true })).toHaveValue("full");
    await expect(page.getByLabel("Opportunity type")).toHaveValue("scholarship");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scholarships$/);
  });

  test("makes active filters removable and offers a full reset", async ({ page }) => {
    await page.goto("/scholarships?q=engineering&level=postgraduate&funding=full");

    const filters = page.getByLabel("Active filters");
    await expect(filters).toBeVisible();
    await expect(filters.getByRole("link", { name: /remove search: engineering/i })).toBeVisible();
    await expect(filters.getByRole("link", { name: /remove postgraduate/i })).toBeVisible();
    await expect(filters.getByRole("link", { name: /remove fully funded/i })).toBeVisible();
    await expect(filters.getByRole("link", { name: "Clear all" })).toHaveAttribute("href", "/scholarships");
  });

  test("provides useful recovery paths for an empty discovery state", async ({ page }) => {
    await page.goto("/scholarships?q=zzzzzzzz-no-result-expected");

    await expect(page.getByRole("heading", { name: "Nothing matches that yet" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Clear all filters" })).toHaveAttribute("href", "/scholarships");
    await expect(page.getByRole("navigation", { name: "Explore other funding" }).getByRole("link", { name: "All opportunities" })).toHaveAttribute("href", "/opportunities");
    await expect(page.getByRole("link", { name: "Fellowships", exact: true })).toHaveAttribute("href", "/fellowships");
    await expect(page.getByRole("link", { name: "Grants", exact: true })).toHaveAttribute("href", "/grants");
  });

  test("ships a measurable public sharing entry point while preserving the current discovery view", async ({ page }) => {
    await page.goto("/scholarships?q=engineering&field=computing");

    await expect(page.getByRole("button", { name: "Share this search" })).toBeVisible();
    await expect(page.getByText("Sharing preserves this discovery view and does not change ranking.")).toBeVisible();
  });
});
