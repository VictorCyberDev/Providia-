import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { APP_NAV, APP_ROUTES, HOME_BELL, HOME_LINKS, SIMPLE_NAV, WORKSPACE_NAV, navFor, sidebarActive, tabOf, type TabId } from "../../src/components/shell/nav";

const APP_DIR = join(__dirname, "../../src/app/app");

test.describe("navigation: reachability and active state", () => {
  test("the mobile tab bar has exactly five distinct slots", () => {
    expect(APP_NAV.length).toBe(5);
    expect(new Set(APP_NAV.map((i) => i.href)).size).toBe(5);
    expect(APP_NAV.map((i) => i.label)).toEqual(["Home", "Scholarships", "Learn", "Career", "Profile"]);
  });

  test("every route in the manifest is within two taps, by a path that really exists", () => {
    const tabHrefs = new Set(APP_NAV.map((i) => i.href));
    const homeHrefs = new Set([...HOME_LINKS.map((l) => l.href), HOME_BELL.href]);
    const meHrefs = new Set(["/app/invite", "/app/me/privacy", "/app/me/security", "/app/me/notifications", "/app/plan", "/app/me/goals", "/app/tools/interview", "/app/tools/cv", "/app/tools/cgpa", "/app/help", "/app/whats-new"]);
    for (const r of APP_ROUTES) {
      expect(r.taps, r.href).toBeLessThanOrEqual(2);
      if (r.via === "tab") expect(tabHrefs.has(r.href), `${r.href} must be a tab`).toBe(true);
      if (r.via === "home") expect(homeHrefs.has(r.href), `${r.href} must be a Home link`).toBe(true);
      if (r.via === "me") expect(meHrefs.has(r.href), `${r.href} must be linked from the Me page`).toBe(true);
      expect(r.taps).toBe(r.via === "tab" ? 1 : 2);
      const page = join(APP_DIR, r.href.replace(/^\/app\/?/, ""), "page.tsx");
      expect(existsSync(page), `${r.href} has a page`).toBe(true);
    }
  });

  test("every new product surface is in the manifest and reachable", () => {
    const hrefs = new Set(APP_ROUTES.map((r) => r.href));
    for (const need of ["/app/learn", "/app/career", "/app/launch", "/app/proof", "/app/today", "/app/twin", "/app/invite", "/app/applications", "/app/vault", "/app/passport", "/app/launch/interviews"]) expect(hrefs.has(need), need).toBe(true);
  });

  test("exactly one tab matches each manifest route, and it is the route's own tab", () => {
    for (const r of APP_ROUTES) {
      const matching = APP_NAV.filter((i) => i.match(r.href));
      expect(matching.length, `${r.href} matches ${matching.length} tabs`).toBe(1);
      expect(tabOf(r.href), r.href).toBe(r.tab);
    }
  });

  test("nested pages keep their parent's tab; look-alike paths match nothing", () => {
    const expectTab: Array<[string, TabId | null]> = [
      ["/app", "home"],
      ["/app/learn/python-for-ai", "learn"],
      ["/app/learn/python-for-ai/assessment", "learn"],
      ["/app/launch/interviews/abc", "career"],
      ["/app/proof/projects/p1", "career"],
      ["/app/career/roles/ai-engineer", "career"],
      ["/app/s/some-scholarship", "explore"],
      ["/app/applications/app_delta/statement", "home"],
      ["/app/vault/doc1", "home"],
      ["/app/letters/l1", "home"],
      ["/app/me/privacy/delete", "me"],
      ["/app/tools/cv", "me"],
      ["/app/plan/checkout", "me"],
      ["/app/learning", null],
      ["/app/learner", null],
      ["/app/meeting", null],
      ["/app/career-x", null],
      ["/apps", null],
      ["/", null],
    ];
    for (const [path, tab] of expectTab) expect(tabOf(path), path).toBe(tab);
  });

  test("desktop sidebar highlights the owning tab (legacy five-tab navigation)", () => {
    expect(sidebarActive("/app")).toBe("/app");
    expect(sidebarActive("/app/applications/app_delta")).toBe("/app");
    expect(sidebarActive("/app/letters/l1")).toBe("/app");
    expect(sidebarActive("/app/vault")).toBe("/app");
    expect(sidebarActive("/app/today")).toBe("/app/explore");
    expect(sidebarActive("/app/launch")).toBe("/app/career");
    expect(sidebarActive("/app/learn")).toBe("/app/learn");
    expect(sidebarActive("/app/me/security")).toBe("/app/me");
    expect(sidebarActive("/nowhere")).toBeNull();
    // never two active sidebar items at once: workspace items do not overlap each other
    for (const r of APP_ROUTES) expect(WORKSPACE_NAV.filter((w) => w.match(r.href)).length, r.href).toBeLessThanOrEqual(1);
  });

  test("simplified navigation (SMART_HOME_V1): Home, Scholarships, Applications, Profile; Learn and Career stay reachable", () => {
    expect(SIMPLE_NAV.map((i) => i.label)).toEqual(["Home", "Scholarships", "Applications", "Profile"]);
    expect(navFor(true)).toBe(SIMPLE_NAV);
    expect(navFor(false)).toBe(APP_NAV);
    const at = (p: string) => sidebarActive(p, SIMPLE_NAV);
    expect(at("/app")).toBe("/app");
    expect(at("/app/explore")).toBe("/app/explore");
    expect(at("/app/s/some-scholarship")).toBe("/app/explore");
    expect(at("/app/applications/app_1/transcript")).toBe("/app/applications");
    expect(at("/app/vault")).toBe("/app/applications");
    expect(at("/app/letters")).toBe("/app/applications");
    expect(at("/app/me/privacy")).toBe("/app/me");
    // Learn and Career are not in the primary navigation but still resolve (to Home), so they never show a blank nav.
    expect(at("/app/learn")).toBe("/app");
    expect(at("/app/career/goals")).toBe("/app");
    // every folder under src/app/app maps to exactly one simplified tab
    for (const d of readdirSync(APP_DIR).filter((x) => statSync(join(APP_DIR, x)).isDirectory())) expect(at(`/app/${d}`), `/app/${d} has no simplified tab`).not.toBeNull();
  });

  test("every top-level folder under src/app/app belongs to a tab, so a new surface cannot be left out of the nav", () => {
    for (const d of readdirSync(APP_DIR).filter((x) => statSync(join(APP_DIR, x)).isDirectory())) expect(tabOf(`/app/${d}`), `/app/${d} has no tab; add it to TAB_PATHS in src/components/shell/nav.ts`).not.toBeNull();
  });

  test("home links are unique and each has a hint", () => {
    expect(new Set(HOME_LINKS.map((l) => l.href)).size).toBe(HOME_LINKS.length);
    for (const l of HOME_LINKS) expect(l.hint.length).toBeGreaterThan(8);
  });
});
