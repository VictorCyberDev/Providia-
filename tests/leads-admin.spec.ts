import { expect, test } from "@playwright/test";

/**
 * Leads and briefing, browser level. The e2e harness has no Supabase and no admin session, so these cover what is observable without one:
 * the APIs and cron routes are closed, the admin pages render their offline explanation and no figures, and nothing leaks.
 * The qualification rules, the database gate and the briefing tiers are covered by tests/unit/leads-qualification.spec.ts and
 * tests/sql/leads-qualification.sql.
 */
test.describe("leads and briefing (closed without an admin)", () => {
  test("the leads API refuses unauthenticated callers for reads and writes", async ({ request }) => {
    const get = await request.get("/api/admin/leads");
    expect([401, 403, 503]).toContain(get.status());
    const post = await request.post("/api/admin/leads", { data: { action: "assess_all" } });
    expect([401, 403, 503]).toContain(post.status());
    for (const res of [get, post]) {
      const body = await res.json();
      expect(body).not.toHaveProperty("queue");
      expect(body).not.toHaveProperty("dossier");
      expect(res.headers()["cache-control"] ?? "").not.toMatch(/public/);
    }
  });

  test("the old outreach route no longer drafts: drafting starts from a qualified lead", async ({ request }) => {
    const res = await request.post("/api/partners/admin/outreach", { data: { action: "draft", providerId: "provider:x", utility: "opportunity_feed" } });
    expect([401, 403, 503, 422]).toContain(res.status());
    expect(res.status()).not.toBe(201);
  });

  test("the briefing cron routes answer 404 without the secret", async ({ request }) => {
    for (const job of ["daily", "urgent", "nope"]) {
      expect((await request.post(`/api/cron/briefing/${job}`)).status()).toBe(404);
      expect((await request.get(`/api/cron/briefing/${job}`, { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
    }
  });

  test("the admin pages are not indexable and show an explanation, not figures, when offline", async ({ page }) => {
    for (const path of ["/admin/briefing", "/admin/leads"]) {
      const res = await page.goto(path);
      expect(res?.status() ?? 0).toBeLessThan(500);
      expect(await page.locator('meta[name="robots"]').evaluateAll((els) => els.map((e) => e.getAttribute("content")).join(" "))).toMatch(/noindex/);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("table")).toHaveCount(0);
    }
  });
});

test.describe("marketing admin (closed without an admin)", () => {
  test("the marketing API refuses unauthenticated callers and returns no figures", async ({ request }) => {
    for (const q of ["", "?days=7", "?days=999"]) {
      const res = await request.get(`/api/admin/marketing${q}`);
      expect([401, 403, 503]).toContain(res.status());
      const body = await res.json();
      expect(body).not.toHaveProperty("totals");
      expect(body).not.toHaveProperty("countries");
      expect(res.headers()["cache-control"] ?? "").not.toMatch(/public/);
    }
  });
  test("the page is noindex and has one h1 with no figures offline", async ({ page }) => {
    await page.goto("/admin/marketing");
    expect(await page.locator('meta[name="robots"]').evaluateAll((els) => els.map((e) => e.getAttribute("content")).join(" "))).toMatch(/noindex/);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("table")).toHaveCount(0);
  });
});

test.describe("people and commercial truth (closed without an admin)", () => {
  test("the people list, person detail and summary APIs refuse unauthenticated callers and return no records", async ({ request }) => {
    for (const path of ["/api/admin/users", "/api/admin/users?payer=1", "/api/admin/users/00000000-0000-4000-8000-000000000000", "/api/admin/summary"]) {
      const res = await request.get(path);
      expect([401, 403, 503]).toContain(res.status());
      const body = await res.json();
      for (const k of ["users", "identity", "commercial", "people"]) expect(body).not.toHaveProperty(k);
    }
  });
});

test.describe("attribution claim (closed without a session)", () => {
  test("refuses an unauthenticated claim and stores nothing", async ({ request }) => {
    const res = await request.post("/api/attribution/claim", { data: { first: { source: "x", landing: "/", at: new Date().toISOString() }, last: null } });
    expect([401, 403, 503]).toContain(res.status());
  });
});

test.describe("growth control plane (closed without an admin)", () => {
  const adminGets = ["/api/admin/actions", "/api/admin/prospects", "/api/admin/prospects/00000000-0000-4000-8000-000000000000", "/api/admin/jobs", "/api/admin/markets", "/api/admin/markets/NG", "/api/admin/brief", "/api/admin/plus-surfaces", "/api/admin/sponsor", "/api/admin/creators", "/api/admin/commissions", "/api/admin/viral", "/api/admin/lifecycle", "/api/admin/campuses", "/api/admin/ambassadors/00000000-0000-4000-8000-000000000000"];
  test("every admin API refuses signed-out callers and returns no records", async ({ request }) => {
    for (const path of adminGets) {
      const res = await request.get(path);
      expect([401, 403, 503], path).toContain(res.status());
      const text = await res.text();
      expect(text, path).not.toMatch(/"(items|rows|creators|campuses|markets|segments|orgs|deals|jobs|surfaces)":\[/);
    }
  });
  test("admin mutations refuse signed-out callers", async ({ request }) => {
    for (const [path, data] of [["/api/admin/actions", { id: "00000000-0000-4000-8000-000000000000", op: "done" }], ["/api/admin/jobs", { job: "growth_intelligence" }], ["/api/admin/sponsor", { op: "org", name: "x" }], ["/api/admin/creators", { op: "create", name: "x" }], ["/api/admin/commissions", { id: 1, to: "approved" }]] as const) {
      const res = await request.post(path, { data });
      expect([401, 403, 503], path).toContain(res.status());
    }
  });
  test("the daily growth route does not exist without the cron secret", async ({ request }) => {
    expect((await request.post("/api/cron/intelligence")).status()).toBe(404);
    expect((await request.get("/api/cron/intelligence", { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
  });
  test("an unknown passport is a 404, its link redirects to attributed signup, and the plus-event endpoint refuses cross-site posts", async ({ request, page }) => {
    expect((await page.goto("/p/abcdefghjk23"))?.status()).toBe(404);
    const go = await request.get("/p/abcdefghjk23/go", { maxRedirects: 0 });
    expect(go.status()).toBe(302);
    expect(go.headers()["location"]).toMatch(/\/signup\?utm_source=passport&utm_medium=share&utm_campaign=opportunity_passport/);
    const ev = await request.post("/api/plus/event", { headers: { origin: "https://evil.example" }, data: { surface: "home", event: "upgrade_clicked" } });
    expect([403, 503]).toContain(ev.status());
    const bad = await request.post("/api/plus/event", { data: { surface: "home", event: "payment_verified" } });
    expect([403, 422, 503]).toContain(bad.status());
  });
});
