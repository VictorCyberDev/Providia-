import { expect, test } from "@playwright/test";

/**
 * Expanded Control Room, browser level. Reuses the approach of tests/m4-control-room.spec.ts: the e2e harness has no Supabase and no
 * admin session, so these cover what is observable without a live database:
 *  - offline, the page keeps the M4 shell, says the sections need Supabase and renders no number for them;
 *  - the section API is closed to everyone but admins (503 offline here, 401/403 when Supabase is on) and never answers 200 with data;
 *  - the page stays one h1 with a usable heading outline.
 * The rendering of every section state (ok, not connected, unavailable, k-floored) is covered by tests/unit/controlroom-render.spec.ts
 * and the loader's isolation by tests/unit/controlroom-loader.spec.ts.
 */
test.describe("control room expansion", () => {
  test("offline: M4 shell intact, expanded sections explain themselves and show no figures", async ({ page }) => {
    await page.goto("/admin/control-room");
    await expect(page.getByRole("heading", { level: 1, name: "Control Room" })).toHaveCount(1);
    await expect(page.getByText("Control Room data appears when Providia is connected to Supabase.")).toBeVisible();
    await expect(page.getByText("The nine sections below read live tables.")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Control Room sections" })).toHaveCount(0);
    await expect(page.locator("article")).toHaveCount(0);
    await expect(page.locator("table")).toHaveCount(0);
  });

  test("section API refuses unauthenticated callers and unknown sections never leak data", async ({ request }) => {
    for (const path of ["/api/admin/control-room/sections", "/api/admin/control-room/sections/opportunity", "/api/admin/control-room/sections/not-a-section"]) {
      const res = await request.get(path);
      expect([401, 403, 503], `${path} -> ${res.status()}`).toContain(res.status());
      const body = await res.json();
      expect(body).toHaveProperty("reason");
      expect(body).not.toHaveProperty("tiles");
      expect(body).not.toHaveProperty("sections");
      expect(res.headers()["cache-control"] ?? "").not.toMatch(/public/);
    }
  });
});
