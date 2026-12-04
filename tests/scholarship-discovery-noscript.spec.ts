import { expect, test } from "@playwright/test";

for (const javaScriptEnabled of [false, true]) {
  test.describe(javaScriptEnabled ? "with JavaScript" : "without JavaScript", () => {
    test.use({ javaScriptEnabled });

    test("search renders visibly and native submission retains a noindex canonical", async ({ page, baseURL }) => {
      const result = await page.goto("/scholarships");
      expect(result?.status()).toBe(200);
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { name: "Scholarships", level: 1 })).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL("/scholarships", baseURL).href);
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

      await main.getByRole("searchbox", { name: "Search scholarships" }).or(main.getByRole("textbox", { name: "Search scholarships" })).fill("ProofBridge");
      await main.getByRole("button", { name: "Search", exact: true }).click();
      await expect(page).toHaveURL(/q=ProofBridge/);
      await expect(main.getByRole("heading", { name: "Results for “ProofBridge”", level: 1 })).toBeVisible();
      await expect(main.getByText("ProofBridge Nearest Scholarship", { exact: true })).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL("/scholarships", baseURL).href);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex, follow/);
    });

    test("deadline topic keeps its existing indexed canonical and native content visible", async ({ page, baseURL }) => {
      const path = "/scholarships/for/closing-soon";
      expect((await page.goto(path))?.status()).toBe(200);
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { name: /^Scholarship deadlines 2026–2027:/, level: 1 })).toBeVisible();
      await expect(main.getByText("ProofBridge Nearest Scholarship", { exact: true })).toBeVisible();
      if (javaScriptEnabled) {
        await main.getByRole("button", { name: "Postgraduate", exact: true }).click();
        await expect(main.getByText("ProofBridge Nearest Scholarship", { exact: true })).toHaveCount(0);
        await main.getByRole("button", { name: "Postgraduate", exact: true }).click();
        await expect(main.getByText("ProofBridge Nearest Scholarship", { exact: true })).toBeVisible();
      }
      const question = main.locator("details > summary").first();
      await question.click();
      await expect(main.locator("details[open]").first()).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(path, baseURL).href);
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

      expect((await page.goto("/scholarships/for/not-a-providia-topic"))?.status()).toBe(404);
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    });
  });
}
