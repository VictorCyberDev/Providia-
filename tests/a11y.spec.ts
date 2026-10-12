import { OPPORTUNITIES } from "../src/data/opportunities";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { seed } from "./helpers";

/**
 * axe-core on key screens. Fails on serious/critical violations only
 * (moderate/minor are logged for triage).
 */
async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const minor = results.violations.filter((v) => !blocking.includes(v));
  if (minor.length) console.log(`[a11y] ${label}: non-blocking`, minor.map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`).join(", "));
  expect(
    blocking.map((v) => ({ id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")) })),
    `${label}: serious/critical axe violations`,
  ).toEqual([]);
}

const PUBLIC = ["/", "/signup", "/login", "/check", `/s/${OPPORTUNITIES.find((o) => o.article)?.slug}`, "/privacy", "/install", "/scholarships/for/nigerian-students", "/guides", "/guides/how-to-apply-for-scholarships-in-nigeria", "/offline", "/this-page-does-not-exist"];
const APP = ["/app", "/app/explore", "/app/applications/app_delta", "/app/vault", "/app/me", "/app/me/goals", "/app/plan/checkout"];
const ADMIN_SYSTEM = ["/admin", "/admin/control-room", "/admin/insights", "/admin/users", "/admin/system", "/admin/letterheads", "/forbidden", "/session-expired", "/maintenance", "/too-many-attempts", "/payment-failed"];

test.describe("a11y: public", () => {
  for (const path of PUBLIC) {
    test(path, async ({ page }) => {
      await seed(page, "signedout");
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await audit(page, path);
    });
  }
});

test.describe("a11y: app (seeded as Chidera)", () => {
  for (const path of APP) {
    test(path, async ({ page }) => {
      await seed(page, "chidera");
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
      await audit(page, path);
    });
  }
});

test.describe("a11y: admin and system", () => {
  for (const path of ADMIN_SYSTEM) {
    test(path, async ({ page }) => {
      await seed(page, "signedout");
      await page.goto(path);
      if (path === "/admin/letterheads") {
        // This page intentionally renders a large library of third-party crest URLs. Waiting for
        // global network-idle makes the accessibility audit depend on external university hosts,
        // even after the actual Providia page is fully rendered. Keep the axe audit unchanged and
        // gate this route on its real rendered content instead.
        await page.getByRole("heading", { name: "Letterheads", exact: true }).waitFor({ state: "visible" });
      } else {
        await page.waitForLoadState("networkidle");
      }
      await audit(page, path);
    });
  }
});
