import { expect, test } from "@playwright/test";

test.describe("M4 control room", () => {
  test("renders the protected operating surface without inventing live data when Supabase is offline", async ({ page }) => {
    await page.goto("/admin/control-room");
    await expect(page.getByRole("heading", { level: 1, name: "Control Room" })).toBeVisible();
    await expect(page.getByText("Milestone 4")).toBeVisible();
    await expect(page.getByText("Control Room data appears when Providia is connected to Supabase.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Control Room" })).toHaveAttribute("aria-current", "page");
  });

  test("renders deterministic operating posture from the privileged read model", async ({ page }) => {
    await page.route("**/api/admin/control-room", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          generatedAt: new Date().toISOString(),
          domain: { providers: 64, programmes: 64, cycles: 64 },
          editorial: {
            total: 64,
            strictVerified: 0,
            states: { discovered: 64 },
            reverifyRequired: 0,
            sourceUnavailable: 0,
            cyclesWithEvidence: 0,
            provenanceCoverage: 0,
          },
          provenance: {
            sources: 0,
            activeSources: 0,
            unavailableSources: 0,
            snapshots: 0,
            evidence: 0,
            tiers: {},
          },
          change: { events: 0, pendingMaterial: 0, pendingCritical: 0, reviews: 0, recent: [] },
          reliability: { errors24: 0, errors7: 15 },
          collector: {
            changedAt: new Date().toISOString(),
            deployedAt: new Date().toISOString(),
            changedAgeHours: 0,
            deployedAgeHours: 0,
          },
          checks: [
            {
              key: "material-change-queue",
              label: "Material change queue",
              status: "healthy",
              value: 0,
              detail: "No unresolved material or critical changes.",
            },
            {
              key: "reverification",
              label: "Re-verification queue",
              status: "healthy",
              value: 0,
              detail: "No cycles currently require re-verification.",
            },
            {
              key: "source-health",
              label: "Source health",
              status: "attention",
              value: 0,
              detail: "No M3 provenance sources have been registered yet.",
            },
            {
              key: "runtime-errors",
              label: "Runtime errors (24 h)",
              status: "healthy",
              value: 0,
              detail: "No application errors recorded in the last 24 hours.",
            },
            {
              key: "collector-freshness",
              label: "Collector state freshness",
              status: "healthy",
              value: 0,
              unit: "h",
              detail: "Hours since collector state last changed; this is not a run-success signal.",
            },
          ],
        }),
      });
    });

    await page.goto("/admin/control-room");
    await expect(page.getByText("Operating posture")).toBeVisible();
    await expect(page.getByText("Attention", { exact: true })).toBeVisible();
    await expect(page.getByText("No M3 provenance sources have been registered yet.")).toBeVisible();
    await expect(page.getByText("Providers").locator("..").getByText("64", { exact: true })).toBeVisible();
    await expect(page.getByText("Provenance coverage").locator("..").getByText("0%", { exact: true })).toBeVisible();
  });
});
