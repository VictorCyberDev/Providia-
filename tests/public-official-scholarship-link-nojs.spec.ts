import { test, expect } from "@playwright/test";

test.use({ javaScriptEnabled: false, serviceWorkers: "block" });

test("the editorial scholarship official source can be followed without scripts or login", async ({ page, context, baseURL }) => {
  const route = "/opportunities/radboud-scholarship-programme";
  const response = await page.goto(route, { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/opportunities\/radboud-scholarship-programme$/);
  const source = page.getByRole("link", { name: "Official source", exact: true }).first();
  await expect(source).toBeVisible();
  const href = await source.getAttribute("href");
  expect(href).toMatch(/^https:\/\/(?:www\.)?ru\.nl\//);
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(source).toHaveAttribute("rel", /noopener/);
  await expect(source).toHaveAttribute("rel", /noreferrer/);
  expect((await source.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await source.focus();
  await expect(source).toBeFocused();

  // Check native navigation, using only a mock response at the actual href.
  await context.route((url) => url.href === href, (route) => route.fulfill({
    contentType: "text/html",
    body: "<title>Provider navigation stub</title><h1>Provider navigation stub</h1>",
  }));
  const popupPromise = context.waitForEvent("page");
  await source.press("Enter");
  const popup = await popupPromise;
  await expect(popup.getByRole("heading", { name: "Provider navigation stub" })).toBeVisible();
  expect(popup.url()).toBe(href);
  expect(page.url()).toBe(new URL(route, baseURL).href);
});
