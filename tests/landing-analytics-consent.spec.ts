import { expect, test, type Page } from "@playwright/test";

type EventData = { k: string; p: string; ms?: number; r?: string; u?: unknown };

async function capture(page: Page, realBrowserModel: boolean) {
  // Model an ordinary browser only in the test context, not in app code.
  if (realBrowserModel) await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => false }));
  const events: EventData[] = [];
  await page.route("**/api/t", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.postData()) events.push(request.postDataJSON() as EventData);
    await route.fulfill({ status: 204 });
  });
  return events;
}

test.use({ serviceWorkers: "block" });

test("first grant emits one current view without pre-choice replay; withdrawal stops measuring", async ({ page }) => {
  const events = await capture(page, true);
  const viewPaths = () => events.filter((e) => e.k === "view").map((e) => e.p);
  const start = Date.parse("2026-12-04T01:00:00Z");
  await page.clock.setFixedTime(start);
  await page.goto("/cookie-settings?utm_source=pre-choice-not-collected", { referer: "https://example.invalid/pre-choice" });
  const choice = page.getByRole("switch", { name: "Analytics", exact: true });
  await expect(choice).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Reject all", exact: true }).click();
  await expect(page.getByText(/Saved 4 Dec 2026/)).toBeVisible();
  expect(events).toHaveLength(0);

  await page.clock.setFixedTime(start + 30_000);
  await choice.click();
  const save = page.getByRole("button", { name: "Save choices", exact: true });
  await save.click();
  await expect.poll(viewPaths).toEqual(["/cookie-settings"]);
  const landingView = events.find((e) => e.k === "view");
  expect(landingView).not.toHaveProperty("u");
  expect(landingView).not.toHaveProperty("r");
  await save.click(); // unchanged explicit choice must not create another view

  await page.clock.setFixedTime(start + 31_200);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect.poll(() => events.filter((e) => e.k === "time").map((e) => e.ms)).toEqual([1200]);
  expect(viewPaths()).toEqual(["/cookie-settings"]);

  await page.getByRole("button", { name: "Reject all", exact: true }).click();
  await expect(choice).toHaveAttribute("aria-checked", "false");
  await page.clock.setFixedTime(start + 60_000);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  const countAfterWithdrawal = events.length;
  await choice.click();
  await save.click();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.clock.setFixedTime(start + 61_000);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect.poll(() => events.filter((e) => e.k === "time").map((e) => e.ms)).toEqual([1200, 1000]);
  expect(countAfterWithdrawal).toBe(2);
  expect(viewPaths()).toEqual(["/cookie-settings"]);

  await page.getByRole("link", { name: "Cookie Policy", exact: true }).first().click();
  await expect(page).toHaveURL(/\/cookies$/);
  await expect.poll(viewPaths).toEqual(["/cookie-settings", "/cookies"]);
});

test("automation remains excluded even after explicit analytics opt-in", async ({ page }) => {
  const events = await capture(page, false);
  await page.goto("/cookie-settings");
  expect(await page.evaluate(() => navigator.webdriver)).toBe(true);
  const choice = page.getByRole("switch", { name: "Analytics", exact: true });
  await choice.click();
  await page.getByRole("button", { name: "Save choices", exact: true }).click();
  await expect(page.getByText(/policy/).filter({ hasText: /^Saved/ })).toBeVisible();
  await page.getByRole("link", { name: "Cookie Policy", exact: true }).first().click();
  await expect(page).toHaveURL(/\/cookies$/);
  expect(events).toHaveLength(0);
});
