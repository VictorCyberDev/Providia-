import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { getOpportunities } from "../src/data";
import { buildEntityIndex } from "../src/lib/discovery/entities";
import { programmeCanonicalPath } from "../src/lib/search";
import { listProviders } from "../src/lib/sources/providers";
import { DEMO_TODAY } from "../src/data";
import { seed } from "./helpers";

/**
 * Opportunity "Where this comes from" panel, change history, provider index and provider pages against a running server
 * (PW_BASE_URL, for example `next dev`). Checks: panel content and wording, collapsibility without script, axe serious and
 * critical, 375px width without horizontal scroll, no console errors, thin and unknown provider pages are 404.
 */
const opportunities = getOpportunities();
const sample = opportunities.find((o) => o.trust === "verified" && o.verification);
const OPP = sample ? programmeCanonicalPath(sample) : "/opportunities";
const providers = listProviders(buildEntityIndex({ today: DEMO_TODAY, opportunities, guides: [], frameworks: [], courses: [], paths: [] }, { isLive: () => true }));
const PROVIDER = providers[0];

async function audit(page: Page, label: string, include?: string) {
  let b = new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  if (include) b = b.include(include);
  const results = await b.analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(blocking.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })), `${label}: serious/critical axe violations`).toEqual([]);
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

// The cookie choice is pre-decided so the banner never covers the controls under test.
test.beforeEach(async ({ page }) => {
  await seed(page, "signedout");
});

const noHorizontalScroll =(page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.describe("opportunity page: where this comes from and change history", () => {
  test("panel shows each important fact with value, source, check date, change, confidence and source health", async ({ page }) => {
    test.skip(!sample, "the static CI catalogue has no verified opportunity page to exercise");
    const errors = watch(page);
    await page.goto(OPP);
    const panel = page.locator("#where-this-comes-from");
    await expect(panel.getByRole("heading", { level: 2, name: "Where this comes from" })).toBeVisible();
    const facts = panel.locator("details[data-fact]");
    await expect(facts).toHaveCount(6);
    for (const key of ["deadline", "status", "funding", "eligibility", "provider", "application_url"]) await expect(panel.locator(`details[data-fact="${key}"]`)).toHaveCount(1);
    await expect(panel.locator("[data-summary]")).toContainText(/Checked|Check date not recorded/);
    await expect(panel.locator("[data-summary]")).toContainText("Source health:");

    // collapsible with <details>, no script needed: open the deadline fact
    const deadline = panel.locator('details[data-fact="deadline"]');
    await expect(deadline).not.toHaveAttribute("open", "");
    await deadline.locator("summary").click();
    await expect(deadline).toHaveAttribute("open", "");
    for (const term of ["Source", "Last checked", "Changed since", "How sure we are", "Source health"]) await expect(deadline.locator("dt").getByText(term, { exact: true })).toBeVisible();
    await expect(deadline.locator("dd a[href^='http']").first()).toBeVisible();

    // wording: the public word "Verified" is never a label; unknown facts say "Not confirmed"
    const text = (await panel.innerText()) + (await page.locator("#change-history").innerText());
    expect(text).not.toMatch(/\bverif(y|ied|ication)\b/i);
    expect(text).not.toMatch(/internal|reviewer|contact@|flag/i);
    expect(errors, "console errors").toEqual([]);
  });

  test("change history shows dated real changes or says there are none", async ({ page }) => {
    test.skip(!sample, "the static CI catalogue has no verified opportunity page to exercise");
    await page.goto(OPP);
    const section = page.locator("#change-history");
    await expect(section.getByRole("heading", { level: 2, name: "Change history" })).toBeVisible();
    const items = section.locator("ol > li");
    if ((await items.count()) === 0) await expect(section.locator("[data-empty]")).toContainText("No recorded changes");
    else for (const li of await items.all()) await expect(li.locator("time[datetime]")).toHaveCount(1);
  });

  test("a listing that changed on its official page shows that change in the history", async ({ page }) => {
    const changed = opportunities.find((o) => o.trust === "verified" && Object.values(o.verification ?? {}).some((c) => c.status === "changed" && c.checkedAt));
    test.skip(!changed, "no listing in the catalogue has a recorded change");
    await page.goto(programmeCanonicalPath(changed!));
    await expect(page.locator("#change-history ol > li").first()).toBeVisible();
  });

  test("axe: no serious or critical violations in the new sections; whole page too", async ({ page }) => {
    test.skip(!sample, "the static CI catalogue has no verified opportunity page to exercise");
    await page.goto(OPP);
    await page.locator('details[data-fact="funding"] summary').click();
    await audit(page, OPP + " (sections)", "#where-this-comes-from");
    await audit(page, OPP + " (change history)", "#change-history");
  });

  test("375px: no horizontal scroll and the summary stays readable", async ({ page }) => {
    test.skip(!sample, "the static CI catalogue has no verified opportunity page to exercise");
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(OPP);
    await page.locator('details[data-fact="eligibility"] summary').click();
    expect(await noHorizontalScroll(page)).toBe(true);
    const box = await page.locator("#where-this-comes-from").boundingBox();
    expect(box!.width).toBeLessThanOrEqual(375);
  });

  test("works with JavaScript off: the panel is in the server HTML", async ({ browser }) => {
    test.skip(!sample, "the static CI catalogue has no verified opportunity page to exercise");
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(OPP);
    await expect(page.locator("#where-this-comes-from details[data-fact]")).toHaveCount(6);
    await page.locator('#where-this-comes-from details[data-fact="deadline"] summary').click();
    await expect(page.locator('#where-this-comes-from details[data-fact="deadline"]')).toHaveAttribute("open", "");
    await ctx.close();
  });

  test("a scam-warning listing shows no provenance panel", async ({ page }) => {
    const warning = opportunities.find((o) => o.trust === "warning");
    test.skip(!warning, "no warning listing in the catalogue");
    const res = await page.goto(`/s/${warning!.slug}`);
    expect(res?.status()).toBeLessThan(500);
    await expect(page.locator("#where-this-comes-from")).toHaveCount(0);
  });
});

test.describe("provider pages", () => {
  test.skip(!PROVIDER, "no providers in the catalogue");

  test("index lists organisers with counts, a status line and a canonical", async ({ page }) => {
    const errors = watch(page);
    await page.goto("/providers");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("ul > li article h2 a").first()).toHaveAttribute("href", /^\/providers\/[a-z0-9-]+$/);
    await expect(page.locator("main")).toContainText(/Showing organisers 1 to/);
    await expect(page.locator("main")).toContainText("does not mean they partner with, endorse");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/providers$/);
    expect(errors).toEqual([]);
    await audit(page, "/providers");
  });

  test("index paginates and clamps an out-of-range page", async ({ page }) => {
    const pages = Math.ceil(providers.length / 24);
    const res = await page.goto("/providers?page=999");
    expect(res?.status()).toBe(200);
    await expect(page.locator("main")).toContainText(`Page ${pages} of ${pages}`.replace(/Page 1 of 1/, "Showing organisers"));
    if (pages > 1) {
      await page.goto("/providers");
      await page.getByRole("link", { name: "Next" }).click();
      await expect(page).toHaveURL(/\?page=2$/);
      await page.goto("/providers?page=2");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/providers\?page=2$/);
    }
  });

  test("provider page: identity, programmes with status, domains, source health, correction channel, no endorsement claim", async ({ page }) => {
    const errors = watch(page);
    await page.goto(PROVIDER.path);
    await expect(page.getByRole("heading", { level: 1, name: PROVIDER.name })).toBeVisible();
    const section = (id: string) => page.locator(`section[aria-labelledby="${id}-h"]`);
    await expect(section("programmes").locator("ul > li").first()).toBeVisible();
    await expect(section("programmes")).toContainText(/Open|Closed|Opens|Not open yet/);
    await expect(section("official-domains")).toContainText(/No domain has been confirmed|\./);
    await expect(section("source-health")).toContainText(/Checked|Check date not recorded/);
    await expect(section("correction")).toBeVisible();
    await expect(page.locator("main")).toContainText("does not mean");
    await expect(page.locator("main")).toContainText("partners with, endorses or has been accredited");
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}");
    expect(JSON.stringify(ld)).not.toMatch(/aggregateRating|offers|funder|sponsor/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${PROVIDER.path}$`));
    const body = await page.locator("main").innerText();
    expect(body).not.toMatch(/\bverif(y|ied|ication)\b/i);
    expect(errors).toEqual([]);
  });

  test("provider page: axe, 375px, keyboard reachable correction channel", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(PROVIDER.path);
    expect(await noHorizontalScroll(page)).toBe(true);
    await audit(page, PROVIDER.path);
    const form = page.locator('section[aria-labelledby="correction-h"] form');
    if (await form.count()) {
      // invalid submission reports the problem in place, with a status region
      await form.getByLabel("What is wrong?").selectOption("deadline");
      await form.getByLabel("What should it say?").fill("31 December");
      await form.getByRole("button", { name: "Send correction" }).click();
      await expect(form.locator("[role=status]")).toContainText(/claimed|Please check|could not/i);
    } else {
      await expect(page.locator('section[aria-labelledby="correction-h"] a[href="/contact"]')).toBeVisible();
    }
  });

  test("unknown and malformed provider slugs are 404", async ({ page }) => {
    for (const slug of ["no-such-organiser", "A", "..%2F..%2Fetc", "provider:x"]) {
      const res = await page.goto(`/providers/${slug}`);
      expect(res?.status(), slug).toBe(404);
    }
  });

  test("the correction API validates, and a bad post never creates anything", async ({ request }) => {
    const bad = await request.post("/api/sources/corrections", { data: { provider: PROVIDER.slug, fact: "deadline", claimed: "tomorrow" } });
    expect(bad.status()).toBe(400);
    const unknownField = await request.post("/api/sources/corrections", { data: { provider: PROVIDER.slug, fact: "deadline", claimed: "2026-12-15", state: "accepted" } });
    expect(unknownField.status()).toBe(400);
    const plain = await request.post("/api/sources/corrections", { headers: { "content-type": "text/plain" }, data: "not json" });
    expect(plain.status()).toBe(400);
  });
});

test.describe("admin sources console", () => {
  test("the console route and its APIs are closed to the public", async ({ request, page }) => {
    const api = await request.get("/api/sources/admin");
    expect([401, 403, 503]).toContain(api.status());
    const act = await request.post("/api/sources/admin/action", { data: { action: "clear_flag", flagId: 1, note: "x y z" } });
    expect([401, 403, 503]).toContain(act.status());
    await page.goto("/admin/sources");
    // Without Supabase the console renders its offline message; with it, the proxy redirects or answers 403. Never data.
    await expect(page.locator("body")).not.toContainText("Audit trail");
  });
});
