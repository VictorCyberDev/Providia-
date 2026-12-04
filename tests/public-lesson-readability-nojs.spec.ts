import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false, serviceWorkers: "block" });

test("public lesson delivers readable content without JavaScript and real not-found status", async ({ page }) => {
  const validPath = "/learn/personal-statements/specific-claims";
  const valid = await page.goto(validPath);
  expect(valid?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/learn\/personal-statements\/specific-claims$/);
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator("#checkpoint")).toBeVisible();
  await expect(page.locator("#practice")).toBeVisible();
  await expect(page.getByText("Loading lesson", { exact: true })).toHaveCount(0);
  const missing = await page.goto("/learn/personal-statements/not-an-existing-lesson");
  expect(missing?.status()).toBe(404);
  await expect(page.locator("#checkpoint")).toHaveCount(0);
});
