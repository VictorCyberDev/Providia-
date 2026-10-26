import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { APP_ROUTES, HOME_BELL, HOME_LINKS } from "../src/components/shell/nav";
import { readStore, seed } from "./helpers";

/**
 * Mission Control (Home) and the Career Twin page, at a desktop width and at 375px. The spec sets its own viewport, so it runs once
 * (in the "desktop" project) rather than twice. Run against a dev server: PW_BASE_URL=http://localhost:3101 NEXT_PUBLIC_DEMO_MODE=1.
 * Demo build: accounts are off, so learning and proof are honestly "unavailable", and everything from this device is real.
 */
const SIZES = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone 375", width: 375, height: 812 },
] as const;

async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(blocking.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })), `${label}: serious/critical axe violations`).toEqual([]);
}

const ready = async (page: Page, testId: string) => {
  await page.getByTestId(testId).waitFor({ state: "visible", timeout: 20_000 });
  await page.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
};

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

for (const size of SIZES) {
  test.describe(`Mission Control, ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, isMobile: false, hasTouch: false });
    test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "this spec sets its own viewport"));

    test("answers where you are, what is next and why, from real state", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app");
      await ready(page, "mission-control");
      // the eight stages, each a link, and where you are
      await expect(page.getByRole("list", { name: /your journey/i }).getByRole("listitem")).toHaveCount(8);
      await expect(page.getByTestId("journey-here")).toBeVisible();
      // one next step, with reasons and the rule that chose it
      const next = page.getByTestId("twin-next");
      await expect(next).toBeVisible();
      await expect(page.getByTestId("twin-next-title")).not.toBeEmpty();
      await expect(next.getByRole("link", { name: "How this is decided" })).toHaveAttribute("href", "/app/twin#how");
      // deadlines, applications and matches come from the seeded device state
      await expect(page.getByTestId("sec-deadlines")).toBeVisible();
      await expect(page.getByTestId("sec-applications").getByText("KAUST Fellowship")).toBeVisible();
      // existing M7 radar is preserved
      await expect(page.getByTestId("radar")).toBeVisible();
      // learning, goal and proof need accounts, which this build does not have: said plainly, never faked
      await expect(page.getByTestId("sec-goal")).toContainText("not available here");
      await expect(page.getByTestId("sec-proof")).toContainText("not available here");
      // no probability anywhere
      const text = (await page.getByTestId("mission-control").innerText()).toLowerCase();
      expect(text).not.toMatch(/% chance|probability of (being )?(hired|selected)|you will (be )?hired/);
      expect(await noHorizontalScroll(page)).toBe(true);
    });

    test("every workspace link and the reminders bell are on Home", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app");
      await ready(page, "mission-control");
      const links = page.getByTestId("workspace-links");
      for (const l of HOME_LINKS) await expect(links.locator(`a[href="${l.href}"]`), l.href).toHaveCount(1);
      const bell = size.width < 1024 ? page.locator(`main a[href="${HOME_BELL.href}"]`) : page.locator(`a[href="${HOME_BELL.href}"]`).first();
      await expect(bell).toHaveCount(1);
    });

    test("first run: nothing saved, nothing started, guidance is honest and useful", async ({ page }) => {
      await seed(page, "chidera");
      const state = await readStore<Record<string, unknown>>(page);
      await page.addInitScript((json: string) => {
        if (window.sessionStorage.getItem("pv:empty-seeded")) return;
        window.localStorage.setItem("pv:state:v2", json);
        window.sessionStorage.setItem("pv:empty-seeded", "1");
      }, JSON.stringify({ ...state, saved: [], applications: [], notices: [] }));
      await page.goto("/app");
      await ready(page, "mission-control");
      await expect(page.getByTestId("sec-applications")).toContainText("No application started");
      await expect(page.getByTestId("sec-deadlines")).toContainText("No dated deadlines yet");
      await expect(page.getByTestId("twin-next-title")).not.toBeEmpty();
      // "what changed" says nothing when nothing changed
      await expect(page.getByTestId("sec-changes")).toHaveCount(0);
    });

    test("axe: no serious or critical violations on Home", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app");
      await ready(page, "mission-control");
      await audit(page, `/app ${size.name}`);
    });

    test("axe in dark mode", async ({ page }) => {
      await seed(page, "chidera", { theme: "dark" });
      await page.goto("/app");
      await ready(page, "mission-control");
      await audit(page, `/app dark ${size.name}`);
    });

    test("the Career Twin page shows every section with its source and the rule", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app/twin");
      await ready(page, "twin-view");
      for (const id of ["goal", "gaps", "proof", "learning", "fits", "applications", "deadlines", "unknowns", "changes", "today"]) await expect(page.getByTestId(`sec-${id}`), id).toBeVisible();
      await expect(page.getByTestId("sec-goal")).toContainText("From Career Intelligence");
      await expect(page.getByTestId("unknowns-list")).toContainText("Your goal, learning and proof are unknown here");
      await expect(page.getByTestId("precedence").getByRole("listitem")).toHaveCount(9);
      expect(await noHorizontalScroll(page)).toBe(true);
      await audit(page, `/app/twin ${size.name}`);
    });

    test("signed out visitors are sent to log in, never shown a Twin", async ({ page }) => {
      await seed(page, "signedout");
      await page.goto("/app/twin");
      await expect(page).toHaveURL(/\/login/);
    });
  });
}

test.describe("navigation shell", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "this spec sets its own viewport"));

  test.describe("phone 375", () => {
    test.use({ viewport: { width: 375, height: 812 }, isMobile: false, hasTouch: false });

    test("five tabs, the right one active, and every manifest tab route is one tap away", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app");
      await ready(page, "mission-control");
      const bar = page.getByRole("navigation", { name: "Primary" }).last();
      await expect(bar.getByRole("link")).toHaveCount(5);
      await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
      for (const r of APP_ROUTES.filter((x) => x.via === "tab" && x.href !== "/app")) {
        await expect(bar.locator(`a[href="${r.href}"]`), r.href).toHaveCount(1);
      }
      await bar.getByRole("link", { name: "Career" }).click();
      await expect(page).toHaveURL(/\/app\/career/);
      await expect(page.getByRole("navigation", { name: "Primary" }).last().getByRole("link", { name: "Career" })).toHaveAttribute("aria-current", "page");
    });

    test("a workspace link from Home lands on its page, and Home stays the active tab", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app");
      await ready(page, "mission-control");
      await page.getByTestId("workspace-links").locator('a[href="/app/vault"]').click();
      await expect(page).toHaveURL(/\/app\/vault/);
      await expect(page.getByRole("navigation", { name: "Primary" }).last().getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    });
  });

  test.describe("desktop", () => {
    test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

    test("the sidebar highlights the most specific item", async ({ page }) => {
      await seed(page, "chidera");
      await page.goto("/app/applications");
      const side = page.locator("aside[aria-label='Primary']");
      await expect(side.getByRole("link", { name: "Applications" })).toHaveAttribute("aria-current", "page");
      await expect(side.getByRole("link", { name: "Home", exact: true })).not.toHaveAttribute("aria-current", "page");
      for (const t of ["Home", "Explore", "Learn", "Career", "Me", "Applications", "Vault", "Passport", "Today", "Career Twin"]) await expect(side.getByRole("link", { name: t, exact: true }), t).toBeVisible();
      await page.goto("/app/twin");
      await expect(side.getByRole("link", { name: "Career Twin" })).toHaveAttribute("aria-current", "page");
    });
  });
});
