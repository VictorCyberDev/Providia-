import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("public discovery remains usable without JavaScript or live catalogue", async ({ page, baseURL }) => {
  const search = "/scholarships";
  const topic = "/scholarships/for/closing-soon";
  const main = page.getByRole("main");

  expect((await page.goto(search))?.status()).toBe(200);
  await expect(main.getByRole("heading", { name: "Scholarships", level: 1 })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(search, baseURL).href);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await main.getByLabel("Search scholarships").fill("ProofBridge");
  await main.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=ProofBridge/);
  await expect(main.getByRole("heading", {name: "Results for “ProofBridge”", level: 1})).toBeVisible();
  await expect(main.getByText("ProofBridge Nearest Scholarship", { exact: true })).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(search, baseURL).href);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex, follow/);

  expect((await page.goto(topic))?.status()).toBe(200);
  await expect(main.getByRole("heading", { name: /^Scholarship deadlines 2026–2027:/, level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Questions students ask" })).toBeVisible();
  await expect(main.getByText("ProofBridge Nearest Scholarship", { exact: true })).toHaveCount(0);
  await main.locator("details > summary").first().click();
  await expect(main.locator("details[open]").first()).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(topic, baseURL).href);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

  expect((await page.goto("/scholarships/for/not-a-providia-topic"))?.status()).toBe(404);
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});
