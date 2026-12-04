import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { seed } from "./helpers";

/**
 * Accessibility sweep of every surface added since the foundation (Learn, Career, Skills, Today, Newsroom,
 * Providers, Partners, widgets, certificate verification, the signed-in app shells).
 * WCAG 2.2 AA tags (axe-core 4.13 supports wcag22aa) + best-practice; fails on serious/critical.
 * Each page is checked at 375px and 1280px in light and dark. Run against a production server:
 *   NEXT_PUBLIC_DEMO_MODE=1 npx next start -p 3111 ; PW_BASE_URL=http://localhost:3111 npx playwright test --project=desktop tests/a11y-new-surfaces.spec.ts
 * Slugs below are taken from content/courses and the live indexes; a page that 404s fails the test (so a renamed course is noticed).
 */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const COURSE = "rag-fundamentals";
const LESSON = "two-phases-of-rag";

const PUBLIC = [
  "/learn",
  "/learn?school=ai&q=rag",
  `/learn/${COURSE}`,
  `/learn/${COURSE}/${LESSON}`,
  "/learn/paths",
  "/learn/paths/ai-agents",
  "/careers",
  "/careers/ai-agent-engineer",
  "/skills",
  "/skills/ai.agent-evaluation",
  "/skills/competencies",
  "/skills/competencies/agents",
  "/today",
  "/newsroom",
  "/providers",
  "/partners",
  "/partners/widgets",
  "/partners/ambassador",
  "/verify/PVD-0000-0000-0000",
  "/embed/v1/funding",
  "/embed/v1/opportunities",
  "/embed/v1/readiness",
  "/embed/v1/roadmap",
];

/** Signed-in shells render in the DEMO harness (local store, seeded as the Chidera fixture). */
const APP = [
  "/app",
  "/app/twin",
  "/app/career",
  "/app/career/roles",
  "/app/career/roles/ai-agent-engineer",
  "/app/career/goals",
  "/app/career/progress",
  "/app/learn",
  `/app/learn/${COURSE}/assessment`,
  `/app/learn/${COURSE}/certificate`,
  "/app/launch",
  "/app/launch/interviews",
  "/app/proof",
  "/app/proof/review",
  "/app/today",
];

const VIEWPORTS = [
  { name: "375", width: 375, height: 800 },
  { name: "1280", width: 1280, height: 900 },
] as const;

// Sandboxed srcdoc previews (/partners/widgets) have no scripts allowed, so axe cannot inject into them and waits until timeout.
// The same widget documents are audited directly at /embed/v1/<widget> in this spec, and the iframes' title is checked by axe on the host page.
async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(TAGS).exclude("iframe[sandbox]").analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const rest = results.violations.filter((v) => !blocking.includes(v));
  if (rest.length) console.log(`[a11y] ${label}: non-blocking`, rest.map((v) => `${v.id}(${v.impact},${v.nodes.length})`).join(", "));
  expect(
    blocking.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })),
    `${label}: serious/critical axe violations`,
  ).toEqual([]);
}

async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
}

for (const vp of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`public ${vp.name}px ${theme}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: theme });
      test("published organiser detail", async ({ page }) => {
        await seed(page, "signedout", { theme });
        const index = await page.goto("/providers");
        expect(index?.ok(), "organiser index status").toBe(true);
        const detail = page.locator('article h2 a[href^="/providers/"]').first();
        await expect(detail).toBeVisible();
        const href = await detail.getAttribute("href");
        expect(href).toMatch(/^\/providers\/[^/?#]+$/);
        const response = await page.goto(href!);
        expect(response?.ok(), `${href} status`).toBe(true);
        await settle(page);
        await audit(page, `${href} @${vp.name} ${theme}`);
      });
      for (const path of PUBLIC) {
        test(path, async ({ page }) => {
          await seed(page, "signedout", { theme });
          const res = await page.goto(path);
          // The certificate lookup answers 404 for an id that was never issued; that page still has to be accessible.
          if (!path.startsWith("/verify/")) expect(res?.status(), `${path} status`).toBeLessThan(400);
          await settle(page);
          await audit(page, `${path} @${vp.name} ${theme}`);
        });
      }
    });
    test.describe(`app ${vp.name}px ${theme}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: theme });
      for (const path of APP) {
        test(path, async ({ page }) => {
          await seed(page, "chidera", { theme });
          await page.goto(path);
          await settle(page);
          // Guard against auditing the login page by accident: the seeded persona must stay on the requested route.
          expect(new URL(page.url()).pathname, `${path} redirected`).toBe(path);
          await expect(page.locator("main, [role=main]").first()).toBeVisible();
          await audit(page, `${path} @${vp.name} ${theme}`);
        });
      }
    });
  }
}
