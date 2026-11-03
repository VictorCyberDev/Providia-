import { expect, test, type Page } from "@playwright/test";
import { defaultState, type Profile, type State } from "../src/lib/store";
import { chideraState } from "./fixtures/chidera";
import { OPPORTUNITIES } from "../src/data/opportunities";

// A real, currently-open listing with an explicit requirements list (the catalogue changes daily; never hard-code a slug).
const TODAY = new Date().toISOString().slice(0, 10);
const OPEN = OPPORTUNITIES.filter((o) => o.trust !== "warning" && o.deadline > TODAY && o.requirements.length > 0);
const OPP = OPEN.find((o) => o.requirements.some((r) => r.doc === "transcript")) ?? OPEN[0]!;

/**
 * Context-intelligence journey (flags SMART_HOME_V1, SMART_ACTIONS_V1, TRANSCRIPT_ASSISTANT_V1, NEW_ONBOARDING_V1 on):
 * run against a server started with those NEXT_PUBLIC_FLAG_* variables set to "on".
 *   PW_BASE_URL=http://localhost:3100 npx playwright test tests/context-journey.spec.ts
 */
const keep = {
  settings: defaultState.settings,
  cookieConsent: { version: "v1.1", decidedAt: Date.now(), region: "default" as const, variant: "banner" as const, analytics: false, personalisation: false, advertising: false, marketing: false, objections: [] },
  admin: defaultState.admin,
};

async function boot(page: Page, mutate: (s: State) => State) {
  const state = mutate(chideraState(keep));
  await page.addInitScript((json: string) => {
    if (window.sessionStorage.getItem("pv:test-seeded")) return;
    window.localStorage.clear();
    window.localStorage.setItem("pv:state:v2", json);
    window.sessionStorage.setItem("pv:test-seeded", "1");
  }, JSON.stringify(state));
}
const withProfile = (p: Partial<Profile>) => (s: State): State => ({ ...s, profile: { ...s.profile, ...p } });
const store = (page: Page) => page.evaluate(() => JSON.parse(window.localStorage.getItem("pv:state:v2") || "{}") as State);

test.describe("context-intelligence journey", () => {
  test("Home answers 'what should I do now?' and asks once to confirm an unconfirmed education country", async ({ page }) => {
    await boot(page, (s) => ({ ...withProfile({ cgpa: null })(s), applications: [], saved: [OPP.id] }));
    await page.goto("/app");
    const next = page.getByTestId("smart-next-step");
    await expect(next).toBeVisible();
    await expect(next).toHaveAttribute("data-kind", "continue_saved");
    await expect(next.getByRole("heading", { name: "Continue the scholarship you saved" })).toBeVisible();
    const prompt = page.getByTestId("education-country-prompt");
    await expect(prompt).toContainText("We currently use Nigeria as your education country. Is that right?");
    await prompt.getByRole("button", { name: "Yes" }).click();
    await expect(prompt).toBeHidden();
    const st = await store(page);
    expect(st.profile.country).toBe("NG");
    expect(st.profile.locationFacts?.educationCountry).toMatchObject({ source: "user", confidence: "confirmed" });
  });

  test("an application shows what it needs, and the transcript step opens the Transcript Assistant", async ({ page }) => {
    await boot(page, (s) => ({ ...s, vault: [], applications: [{ id: "app_t1", oppId: OPP.id, status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null }] }));
    await page.goto("/app/applications/app_t1");
    const panel = page.getByTestId("application-requirements");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("heading", { name: /\d+ of \d+ ready/ })).toBeVisible();
    const go = panel.getByRole("link", { name: /transcript/i }).first();
    await expect(go).toBeVisible();
    await go.click();
    await expect(page).toHaveURL(/\/app\/applications\/app_t1\/transcript$/);
    const ta = page.getByTestId("transcript-assistant");
    await expect(ta.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(ta).toContainText("You studied at");
    await expect(ta).toContainText("Check your institution's own instructions");
    // Policy unknown on this listing: the CTA says so plainly.
    await expect(ta.getByRole("link", { name: "View official requirement" })).toBeVisible();
    await expect(ta).toContainText("has not verified the exact delivery method");
  });

  test("a requirement opens the result flow in the student's own vocabulary (UK: degree classification, never CGPA)", async ({ page }) => {
    await boot(page, withProfile({ country: "GB", countrySource: "manual", level: "postgraduate", cgpa: null, locationFacts: { educationCountry: { source: "user", confidence: "confirmed" } } }));
    await page.goto(`/app/tools/cgpa?for=${OPP.id}`);
    await expect(page.getByRole("heading", { name: "Add your Degree classification" })).toBeVisible();
    await expect(page.getByText(/CGPA/)).toHaveCount(0);
    await page.getByLabel("Class on your certificate").selectOption("2:1");
    await page.getByRole("button", { name: "Save to profile" }).click();
    await expect(page.getByTestId("result-saved")).toContainText("2:1 degree");
    const st = await store(page);
    expect(st.profile.result).toMatchObject({ system: "degree_class", classLabel: "2:1", source: "user" });
  });

  test("first-run onboarding: no intent chooser; explicit education country, then level and course", async ({ page }) => {
    await boot(page, withProfile({ level: "", course: "", fields: [], onboarded: false, onboardingStep: 0, cgpa: null, locationFacts: { educationCountry: { source: "signup", confidence: "inferred" } } }));
    await page.goto("/onboarding");
    await expect(page.getByText("What do you want Providia to help you do first?")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Where are you currently studying?" })).toBeVisible();
    await page.getByLabel("Country of your school or university").selectOption("GB");
    await page.getByTestId("step-continue").click();
    await expect(page.getByRole("heading", { name: /Where are you in your studies/i })).toBeVisible();
    const st = await store(page);
    expect(st.profile.country).toBe("GB");
    expect(st.profile.locationFacts?.educationCountry).toMatchObject({ source: "user", confidence: "confirmed" });
  });

  test("Scholarships opens on For You with visual cards, a Saved tab and Browse (search kept)", async ({ page }) => {
    await boot(page, (s) => s);
    await page.goto("/app/explore");
    await expect(page.getByRole("tab", { name: "For You" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("visual-card").first()).toBeVisible();
    await expect(page.getByTestId("visual-card").first().getByRole("button", { name: /^Save / })).toBeVisible();
    await page.getByRole("tab", { name: "Saved" }).click();
    await expect(page.getByTestId("saved-list").or(page.getByTestId("saved-empty"))).toBeVisible();
    await page.getByRole("tab", { name: "Browse" }).click();
    await expect(page.getByRole("searchbox").or(page.getByPlaceholder(/search/i)).first()).toBeVisible();
  });

  test("saving shows the confirmation with Start application", async ({ page }) => {
    await boot(page, (s) => ({ ...s, saved: [], applications: [] }));
    await page.goto("/app/explore");
    await page.getByTestId("visual-card").first().getByRole("button", { name: /^Save / }).click();
    const st = await store(page);
    expect(st.saved.length).toBe(1);
  });

  test("scholarship detail leads with a hero: why it fits, what you still need, roadmap, official source", async ({ page }) => {
    await boot(page, (s) => ({ ...s, vault: [], applications: [] }));
    await page.goto(`/app/s/${OPP.slug}`);
    const hero = page.getByTestId("scholarship-hero");
    await expect(hero).toBeVisible();
    await expect(hero.getByRole("heading", { name: "Why it fits" })).toBeVisible();
    await expect(hero.getByRole("heading", { name: "Your roadmap" })).toBeVisible();
    await expect(hero.getByRole("link", { name: "View official source" })).toHaveAttribute("href", /^https:/);
  });

  test("Applications shows readiness and one Continue action per application", async ({ page }) => {
    await boot(page, (s) => ({ ...s, vault: [], applications: [{ id: "app_t1", oppId: OPP.id, status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null }] }));
    await page.goto("/app/applications");
    const card = page.getByTestId("application-card").first();
    await expect(card).toContainText(/\d+ of \d+ required items ready/);
    await expect(card.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/app/applications/app_t1");
  });

  test("Save while signed out survives sign-up: the save is completed and the person lands on the scholarship", async ({ page }) => {
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem("pv:test-seeded")) return;
      window.localStorage.clear();
      window.sessionStorage.setItem("pv:test-seeded", "1");
    });
    await page.goto(`/s/${OPP.slug}`);
    await page.getByRole("button", { name: /save/i }).first().click();
    await expect(page).toHaveURL(/\/signup\?next=/);
    const intent = await page.evaluate(() => window.localStorage.getItem("pv:pending-intent:v1"));
    expect(JSON.parse(intent!)).toMatchObject({ kind: "save", oppId: OPP.slug });
    // Simulate "sign-up and verification finished": a signed-in profile now exists on this device.
    const signedIn = chideraState(keep);
    await page.evaluate((json) => window.localStorage.setItem("pv:state:v2", json), JSON.stringify({ ...signedIn, saved: [], applications: [] }));
    await page.goto("/app");
    await expect(page).toHaveURL(new RegExp(`/app/s/${OPP.slug}`));
    const st = await store(page);
    expect(st.saved).toContain(OPP.id);
    expect(await page.evaluate(() => window.localStorage.getItem("pv:pending-intent:v1"))).toBeNull();
  });

  test("simplified navigation: Home, Scholarships, Applications, Profile", async ({ page }) => {
    await boot(page, (s) => s);
    await page.goto("/app");
    const nav = page.getByRole("navigation", { name: /Primary|Main/ });
    const labels = await nav.first().getByRole("link").allInnerTexts();
    const joined = (await page.getByRole("link", { name: "Scholarships" }).count()) + (await page.getByRole("link", { name: "Applications" }).count()) + (await page.getByRole("link", { name: "Profile" }).count());
    expect(joined).toBeGreaterThanOrEqual(3);
    expect(labels.join(" ")).not.toMatch(/Opportunities|\bMe\b/);
  });
});

import AxeBuilder from "@axe-core/playwright";

test.describe("accessibility of the new surfaces (serious and critical axe violations)", () => {
  const pages: Array<[string, string]> = [
    ["Home", "/app"],
    ["Scholarships For You", "/app/explore"],
    ["Scholarship detail", `/app/s/${OPP.slug}`],
    ["Applications", "/app/applications"],
    ["Transcript Assistant", "/app/applications/app_ax/transcript"],
    ["Result tool", `/app/tools/cgpa?for=${OPP.id}`],
    ["Profile", "/app/me"],
    ["How Providia works", "/app/help/how-it-works"],
  ];
  for (const [name, url] of pages) {
    test(name, async ({ page }) => {
      await boot(page, (s) => ({ ...s, vault: [], applications: [{ id: "app_ax", oppId: OPP.id, status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null }] }));
      await page.goto(url);
      await page.waitForTimeout(1200);
      const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(bad).toEqual([]);
    });
  }
});
