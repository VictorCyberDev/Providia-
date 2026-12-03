import { OPPORTUNITIES } from "../src/data/opportunities";
import { expect, test } from "@playwright/test";
import { readStore, seed } from "./helpers";

/**
 * Smoke tests (milestone 12). Run against the dev server:
 *   npx playwright test tests/smoke.spec.ts --project=desktop
 * Service-worker tests need a production server: PW_PROD=1 PW_BASE_URL=http://localhost:3000
 */

test.describe("system pages", () => {
  test("generic 404 renders with a way forward", async ({ page }) => {
    const res = await page.goto("/this-page-does-not-exist-123");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "We couldn’t find that page" })).toBeVisible();
    await expect(page.getByText("The link may be old or mistyped.")).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search scholarships" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("link", { name: "Browse scholarships" })).toHaveAttribute("href", "/scholarships");
  });

  test("/offline renders statically and lists saved items from this device", async ({ page, context }) => {
    // Static HTML already carries the message (works with no JS / from the SW cache).
    const res = await page.request.get("/offline");
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain("Reconnect to open full listings, verify deadlines, or sync changes.");

    await seed(page, "chidera");
    await page.goto("/offline");
    await context.setOffline(true);
    await expect(page.getByRole("heading", { level: 1, name: "You’re offline" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Saved summaries on this device" })).toBeVisible();
    await expect(page.getByText("These copies may be out of date.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open saved opportunities" })).toHaveCount(0);
    await context.setOffline(false);
  });

  for (const [path, heading] of [
    ["/forbidden", "This page is private"],
    ["/session-expired", "You were signed out for safety"],
    ["/maintenance", "Back in about 20 minutes"],
    ["/too-many-attempts", "Let’s slow down a little"],
    ["/payment-failed", "Your payment didn’t go through"],
  ] as const) {
    test(`${path} renders`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    });
  }

  test("a bad unsubscribe link explains itself and points to email settings", async ({ page, request }) => {
    await page.goto("/unsubscribe?u=00000000-0000-0000-0000-000000000000&k=digest&t=nope");
    await expect(page.getByRole("heading", { level: 1, name: "This unsubscribe link didn’t work" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Email settings" })).toHaveAttribute("href", "/app/me/notifications");
    expect((await request.post("/api/unsubscribe?u=x&k=digest&t=y")).status()).toBe(400);
  });

  test("notification settings has deadline reminder emails and the digest", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/me/notifications");
    await expect(page.getByText("Deadline reminder emails")).toBeVisible();
    await expect(page.getByText("Weekly email digest")).toBeVisible();
  });

  test("too-many-attempts counts down live", async ({ page }) => {
    await page.goto("/too-many-attempts");
    const clock = page.locator("time");
    await expect(clock).toHaveText(/1[34]:\d\d/);
    const first = await clock.textContent();
    await expect.poll(async () => clock.textContent(), { timeout: 4000 }).not.toBe(first);
  });
});

test.describe("platform", () => {
  test("scholarship filters for nationality and destination, with a global SEO title", async ({ page }) => {
    await page.goto("/scholarships?nationality=IN&study=GB");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("in United Kingdom for India citizens");
    await expect(page).toHaveTitle(/Scholarships in the United Kingdom for India Students|Scholarships in United Kingdom/);
    await expect(page.getByLabel("Your nationality")).toHaveValue("IN");
    await expect(page.getByLabel("Study in")).toHaveValue("GB");
  });

  test("amounts default to US dollars and switch to naira", async ({ page }) => {
    await page.goto("/scholarships");
    const money = page.locator("[data-money]").first();
    await expect(money).toContainText("$");
    const headerSwitcher = page.locator("header").getByTestId("currency-switch").first();
    const inMobileMenu = !(await headerSwitcher.isVisible());
    const menu = page.getByRole("dialog", { name: "Menu" });
    if (inMobileMenu) await page.getByRole("button", { name: "Menu", exact: true }).click();
    const switcher = inMobileMenu ? menu.getByRole("combobox", { name: "Show amounts in" }) : headerSwitcher;
    // Wait until client hydration attaches the listener; otherwise a native change can be lost.
    await expect(switcher).toHaveAttribute("data-hydrated", "true");
    await expect(switcher).toBeEnabled();
    await switcher.selectOption("NGN");
    await expect(switcher).toHaveValue("NGN");
    if (inMobileMenu) {
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    }
    await expect(money).toContainText("₦");
  });

  test("public pages hydrate cleanly on a later day and in another timezone", async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: "America/Los_Angeles" });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date(Date.now() + 2 * 86_400_000) });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const path of ["/", "/scholarships", "/scholarships/for/fully-funded"]) {
      await page.goto(path, { waitUntil: "load" });
      await page.waitForTimeout(1500);
    }
    expect(errors.filter((e) => /418|hydrat/i.test(e))).toEqual([]);
    await ctx.close();
  });

  test("manifest is valid", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBeTruthy();
    const m = await res.json();
    expect(m.name).toBe("Providia");
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBeTruthy();
    expect(m.theme_color).toMatch(/^#[0-9a-f]{3,8}$/i);
    const icons = m.icons as Array<{ sizes: string; purpose?: string; src: string }>;
    expect(icons.some((i) => i.sizes === "192x192")).toBeTruthy();
    expect(icons.some((i) => i.sizes === "512x512")).toBeTruthy();
    expect(icons.some((i) => (i.purpose ?? "").includes("maskable"))).toBeTruthy();
    for (const i of icons) expect((await request.get(i.src)).ok(), `icon ${i.src}`).toBeTruthy();
  });

  test("public pages are indexable; the app is not", async ({ request, page }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/User-Agent:\s*\*/i);
    expect(robots).toMatch(/Allow:\s*\/\s*$/im);
    // The app sends noindex instead of being blocked, so Google can see the noindex.
    expect(robots).not.toMatch(/Disallow:\s*\/app/im);
    expect(robots).toMatch(/Disallow:\s*\/api\//im);
    expect(robots).toMatch(/Sitemap:/i);
    await page.goto("/");
    const content = await page.locator('meta[name="robots"]').evaluateAll((els) => els.map((e) => e.getAttribute("content")).join(" "));
    expect(content).not.toMatch(/noindex/);
    // /sitemap.xml is an index: read every file it lists, so the assertion covers the whole public set.
    const index = await (await request.get("/sitemap.xml")).text();
    const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
    const sitemap = (await Promise.all(files.map(async (f) => (await request.get(f)).text()))).join("\n");
    expect(sitemap).toContain("/scholarships/nigeria");
    expect(sitemap).not.toMatch(/\/scholarships\/(eritrea|comoros|somalia)</);
    for (const path of ["/", "/scholarships", "/guides", "/scholarships/for/nigerian-students"]) {
      expect((await request.get(path)).headers()["x-robots-tag"] ?? "", `${path} must be indexable`).not.toMatch(/noindex/);
    }
    const app = await request.get("/app");
    expect(app.headers()["x-robots-tag"] ?? "").toMatch(/noindex/);
  });

  test("service worker registers and precaches /offline", async ({ page }) => {
    test.skip(!process.env.PW_PROD, "Only meaningful against a production server (set PW_PROD=1).");
    await page.goto("/");
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope).toMatch(/\/$/);
    await expect
      .poll(async () => page.evaluate(async () => !!(await caches.match("/offline"))), { timeout: 15_000 })
      .toBeTruthy();
  });
});

test.describe("admin", () => {
  test("overview shows real listing counts, no sample data", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(page.getByTestId("live-count")).toHaveText(String(OPPORTUNITIES.length));
    await expect(page.getByText(/sample data|fictional/i)).toHaveCount(0);
  });
});

// User journeys (sign-up paths, onboarding, opportunity → article, closed 404) live in tests/flows.spec.ts.
