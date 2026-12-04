import { expect, test } from "@playwright/test";
import { SITE_URL } from "../src/lib/config";

test.use({ javaScriptEnabled: false });

test("public discovery exposes native search, deadline guidance and canonical policy without JavaScript", async ({ page }) => {
  const search = "/scholarships";
  const topic = "/scholarships/for/closing-soon";
  const main = page.getByRole("main");

  expect((await page.goto(search))?.status()).toBe(200);
  await expect(main.getByRole("heading", { name: "Scholarships", level: 1 })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(search, SITE_URL).href);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  const query = "NativeDiscoveryCheck";
  await main.getByLabel("Search scholarships").fill(query);
  const [result] = await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().isNavigationRequest() &&
        url.pathname === search && url.searchParams.get("q") === query;
    }),
    main.getByRole("button", { name: "Search", exact: true }).click(),
  ]);
  expect(result.request().method()).toBe("GET");
  expect(result.status()).toBe(200);
  await expect(main.getByRole("heading", { name: `Results for “${query}”`, level: 1 })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(search, SITE_URL).href);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex, follow/);

  expect((await page.goto(topic))?.status()).toBe(200);
  await expect(main.getByRole("heading", { name: /^Scholarship deadlines \d{4}–\d{4}:/, level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Questions students ask" })).toBeVisible();
  const firstFaq = main.locator("details").first();
  await expect(firstFaq).not.toHaveAttribute("open", "");
  await firstFaq.locator("summary").click();
  await expect(firstFaq).toHaveAttribute("open", "");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(topic, SITE_URL).href);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

  expect((await page.goto("/scholarships/for/not-a-providia-topic"))?.status()).toBe(404);
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});
