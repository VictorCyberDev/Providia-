import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

test("the production worker keeps the offline shell and no app pages or RSC records", async ({ page, context }) => {
  test.skip(!process.env.PW_PROD, "Production build only");
  await seed(page, "chidera");
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!await caches.match("/offline"))).toBe(true);

  const normal = await page.goto("/app/explore?view=saved");
  expect(normal?.ok()).toBe(true);
  expect(normal?.fromServiceWorker()).toBe(true);
  await expect.poll(() => page.evaluate(async () => {
    const keys = (await caches.keys()).filter((key) => key.startsWith("pv-"));
    return (await Promise.all(keys.map(async (key) => (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname)))).flat()
      .filter((path) => path !== "/offline" && !path.startsWith("/_next/static/") && !path.startsWith("/icons/") && path !== "/icon.svg");
  })).toEqual([]);

  await context.setOffline(true);
  const fallback = await page.goto("/app/explore?view=saved&offline-check=cold");
  const observed = await page.evaluate(() => ({ heading: document.querySelector("h1")?.textContent, online: navigator.onLine }));
  expect({ path: new URL(page.url()).pathname, status: fallback?.status(), worker: fallback?.fromServiceWorker(), ...observed }).toEqual({ path: "/offline", status: 200, worker: true, heading: "You’re offline", online: false });
  await expect(page.getByRole("heading", { name: "You’re offline", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saved summaries on this device", exact: true })).toBeVisible();
  await expect(page.getByText("These copies may be out of date.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open saved opportunities" })).toHaveCount(0);
});
