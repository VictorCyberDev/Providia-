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
    expect(await res.text()).toContain("saved scholarships and drafts are still here");

    await seed(page, "chidera");
    await page.goto("/offline");
    await context.setOffline(true);
    await expect(page.getByRole("heading", { level: 1, name: "You’re offline" })).toBeVisible();
    await expect(page.getByText(/Your \d+ saved scholarships? and drafts are still here/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Open saved scholarships" })).toBeVisible();
    await context.setOffline(false);
  });

  test("500 page appears when a route throws, and Try again recovers", async ({ page }) => {
    await page.goto("/demo-500");
    await page.getByRole("button", { name: "Simulate a server error" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Something went wrong on our side" })).toBeVisible();
    await expect(page.getByText("It’s not you. Your work is saved.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Check status" })).toHaveAttribute("href", "/status");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: "Simulate a server error" })).toBeVisible();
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

  test("too-many-attempts counts down live", async ({ page }) => {
    await page.goto("/too-many-attempts");
    const clock = page.locator("time");
    await expect(clock).toHaveText(/1[34]:\d\d/);
    const first = await clock.textContent();
    await expect.poll(async () => clock.textContent(), { timeout: 4000 }).not.toBe(first);
  });
});

test.describe("platform", () => {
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

  test("robots.txt disallows all and pages carry noindex", async ({ request, page }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/User-Agent:\s*\*/i);
    expect(robots).toMatch(/Disallow:\s*\/\s*$/im);
    await page.goto("/");
    const content = await page.locator('meta[name="robots"]').first().getAttribute("content");
    expect(content).toMatch(/noindex/);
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
  test("email-quota demo toggle persists across reloads", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto("/admin/ops#demo");
    const capped = page.getByRole("radio", { name: /Daily cap reached/ });
    await capped.check();
    await expect(capped).toBeChecked();
    expect((await readStore<{ admin: { emailQuota: string } }>(page)).admin.emailQuota).toBe("capped");
    await page.reload();
    await expect(page.getByRole("radio", { name: /Daily cap reached/ })).toBeChecked();
    // Overview reflects it.
    await page.goto("/admin");
    await expect(page.getByText("Daily email cap reached.")).toBeVisible();
    // Restore.
    await page.goto("/admin/ops#demo");
    await page.getByRole("radio", { name: /^Normal/ }).check();
  });

  test("Publish stays disabled until all 4 gates are done", async ({ page }) => {
    await page.goto("/admin/ops");
    const row = page.locator("li", { hasText: "Harbourline Tech Bursary" });
    const publish = row.getByRole("button", { name: "Publish" });
    await expect(publish).toBeDisabled();
    await row.getByRole("checkbox", { name: "Facts checked" }).check();
    await row.getByRole("checkbox", { name: "Insight added" }).check();
    await expect(publish).toBeDisabled(); // no editor named yet
    await row.getByRole("combobox").selectOption("[Editor C]");
    await expect(publish).toBeEnabled();
  });

  test("Export CSV downloads sample data", async ({ page }) => {
    await page.goto("/admin");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/providia-overview-sample-.*\.csv$/);
  });

  test("maintenance mode redirects the app and can be exited", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/admin/ops#demo");
    await page.getByRole("switch", { name: "Maintenance mode" }).click();
    await page.goto("/app");
    await expect(page).toHaveURL(/\/maintenance$/);
    await page.getByRole("button", { name: /Exit maintenance/ }).click();
    await expect(page).toHaveURL(/\/app$/);
  });
});

/* ------------------------------------------------------------------------
 * TODO(lead): flows owned by other workstreams — fill in once their labels settle.
 * ------------------------------------------------------------------------ */
test.describe("flows (TODO)", () => {
  test.fixme("sign-up with email: /signup → email → code 123456 → checks → onboarding", async () => {
    // TODO: use labels from src/app/(auth)/signup/**. Demo code is 123456 (DEMO_EMAIL_CODE).
  });
  test.fixme("sign-up with Google: /signup → Continue with Google → chooser → onboarding", async () => {
    // TODO: GooglePath board labels.
  });
  test.fixme("onboarding: country-driven questions → /app", async () => {
    // TODO: src/app/onboarding labels.
  });
  test.fixme("opportunity → article: /app/explore card → /app/s/[slug]", async () => {
    // TODO: discovery workstream labels.
  });
  test.fixme("expired /s/* URL shows the 'may have closed' 404 variant", async () => {
    // TODO: discovery workstream builds this inside the article routes (uses SystemPage).
  });
});
