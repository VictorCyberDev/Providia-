import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false, serviceWorkers: "block" });

test("public lesson has readable HTML with JavaScript off and absent lessons are real 404s", async ({ page }) => {
  const route = "/learn/personal-statements/specific-claims";
  const active = await page.goto(route, { waitUntil: "domcontentloaded" });
  expect(active?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("#checkpoint")).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/learn\/personal-statements\/specific-claims$/);

  const missing = await page.goto("/learn/personal-statements/not-an-actual-lesson", { waitUntil: "domcontentloaded" });
  expect(missing?.status()).toBe(404);
  await expect(page.locator("#checkpoint")).toHaveCount(0);
});
