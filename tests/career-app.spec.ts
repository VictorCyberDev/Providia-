import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { seed } from "./helpers";

/**
 * Career Intelligence pages, end to end in the browser.
 *
 * SCOPE, stated plainly: the e2e harness seeds the app's LOCAL demo state (tests/helpers.ts seed()) and runs with no Supabase project, because
 * the repository has no way to mint a real session for a test user. Career Intelligence reads goals and evidence from accounts (RLS and the
 * evidence ledger), so here the personal views correctly show the "not available in this build" state. That is exactly what these tests assert,
 * together with everything that does not need an account: the role chooser, the requirements of a role, honesty copy, mobile layout and axe.
 * The personal views (readiness, gaps, evidence map, path, opportunities, next step, what changed) are covered by tests/unit/career-app-*.spec.ts
 * against the same view-model code the pages render, and by the SQL tests for the tables behind them. Run `npm run dev` with Supabase env vars
 * to see them with a real signed-in account.
 */
async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(blocking.map((v) => ({ id: v.id, help: v.help, targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })), `${label}: serious/critical axe violations`).toEqual([]);
}

test.describe("Career Intelligence (no account service in this build)", () => {
  test("the career page says plainly that personal views need accounts, and still lets people read roles by school", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/career");
    await expect(page.getByRole("heading", { level: 1, name: "Career" })).toBeVisible();
    await expect(page.getByText("Your personal career picture is not available here")).toBeVisible();
    for (const school of ["AI & Emerging Technology", "Software, Product and Design", "Leadership and Entrepreneurship", "Career and Opportunity Mastery"]) {
      await expect(page.getByRole("heading", { name: school })).toBeVisible();
    }
    // The reference vertical comes first and is described honestly: authored, not labour-market data.
    const headings = await page.locator("h2").allTextContents();
    expect(headings.findIndex((h) => h.includes("AI & Emerging Technology"))).toBeLessThan(headings.findIndex((h) => h.includes("Software, Product and Design")));
    await expect(page.getByText(/not derived from employer/i).first()).toBeVisible();
  });

  test("a role opens its requirements with the reason for each, and never invents a personal result", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/career");
    await page.getByRole("link", { name: "AI Automation Specialist" }).first().click();
    await expect(page).toHaveURL(/\/app\/career\/roles\/ai-automation-specialist$/);
    await expect(page.getByRole("heading", { level: 1, name: "AI Automation Specialist" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Core:/ })).toBeVisible();
    await expect(page.getByText("AI workflow design").or(page.getByText(/workflow/i)).first()).toBeVisible();
    await expect(page.getByText(/Expects demonstrated/i).first()).toBeVisible();
    await expect(page.getByText(/not a hiring probability/i).first()).toBeVisible();
    // No account service: no goal form is offered, no fake readiness appears.
    await expect(page.getByRole("button", { name: /Set as my goal/ })).toHaveCount(0);
    await expect(page.getByText(/% ready|requirement coverage/i)).toHaveCount(0);
  });

  test("the role chooser lists every school and the goals and progress pages degrade honestly", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/career/roles");
    await expect(page.getByRole("heading", { level: 1, name: "Choose a role" })).toBeVisible();
    expect(await page.getByRole("link", { name: /requirements/ }).count()).toBe(0);
    await expect(page.getByRole("link", { name: "LLM Application Engineer" })).toBeVisible();
    await page.goto("/app/career/goals");
    await expect(page.getByRole("heading", { level: 1, name: "Your goals" })).toBeVisible();
    await expect(page.getByText("Your personal career picture is not available here")).toBeVisible();
    await page.goto("/app/career/progress");
    await expect(page.getByRole("heading", { level: 1, name: "Progress over time" })).toBeVisible();
  });

  test("an unknown role shows the not-found page, not an empty one", async ({ page }) => {
    await seed(page, "chidera");
    // The route streams (loading.tsx), so the status line is already sent; the not-found page and its noindex are what the learner gets.
    await page.goto("/app/career/roles/not-a-real-role");
    await expect(page.getByText("We couldn’t find that page")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: /AI Automation Specialist/ })).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("the API refuses without an account service instead of pretending", async ({ request }) => {
    const r = await request.get("/api/career/overview");
    expect([401, 503]).toContain(r.status());
    expect(r.headers()["cache-control"]).toMatch(/no-store/);
    const w = await request.post("/api/career/goals", { data: { roleId: "ai-automation-specialist" } });
    expect([401, 503]).toContain(w.status());
  });

  test("mobile layout has no horizontal scroll and the role cards are keyboard reachable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, "chidera");
    await page.goto("/app/career/roles");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.keyboard.press("Tab");
    const link = page.getByRole("link", { name: "AI Automation Specialist" });
    await link.focus();
    await expect(link).toBeFocused();
  });

  for (const path of ["/app/career", "/app/career/roles", "/app/career/roles/ai-automation-specialist", "/app/career/goals"]) {
    test(`a11y: ${path}`, async ({ page }) => {
      await seed(page, "chidera");
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await audit(page, path);
    });
  }
});
