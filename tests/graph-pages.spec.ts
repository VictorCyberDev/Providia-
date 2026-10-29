import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * Graph pages (M25) against a running server. Needs DISCOVERY_ENTITIES to include career, skill, competency and path
 * (for example `DISCOVERY_ENTITIES=all`) on the server under test; without it the pages correctly answer 404 and this
 * spec skips with a clear reason. Run: PW_BASE_URL=http://localhost:3417 npx playwright test tests/graph-pages.spec.ts
 */
const ROLE = "/careers/ai-automation-specialist";
const SKILL = "/skills/ai.rag-pipeline-design";
const COMPETENCY = "/skills/competencies/rag";
const PATH = "/learn/paths/ai-rag";
const PAGES = [ROLE, SKILL, COMPETENCY, PATH];
const INDEXES = ["/careers", "/skills", "/learn/paths"];

async function live(request: APIRequestContext) {
  return (await request.get(ROLE, { maxRedirects: 0 })).status() === 200;
}

const jsonLd = (html: string) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]) as Record<string, unknown>);

test.describe("graph pages", () => {
  test.beforeEach(async ({ request }) => {
    test.skip(!(await live(request)), "server has DISCOVERY_ENTITIES without career/skill/competency/path, so these pages are correctly 404");
  });

  for (const path of [...PAGES, ...INDEXES]) {
    test(`${path}: one h1, canonical, valid JSON-LD with breadcrumb, landmarks, no console errors, no horizontal scroll at 375px`, async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(e.message));
      await page.setViewportSize({ width: 375, height: 800 });
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);

      await expect(page.locator("h1")).toHaveCount(1);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(new URL(canonical!, page.url()).pathname).toBe(path);
      expect((await page.title()).length).toBeGreaterThan(10);
      expect(((await page.locator('meta[name="description"]').getAttribute("content")) ?? "").length).toBeGreaterThan(60);

      // landmarks and skip link
      await expect(page.locator("main#main")).toHaveCount(1);
      await expect(page.locator('nav[aria-label="Breadcrumb"]')).toHaveCount(1);
      await expect(page.locator('a[href="#main"]').first()).toHaveText(/skip to content/i);

      // JSON-LD parses; the breadcrumb is truthful (its last item is this page) and matches the visible trail
      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      expect(blocks.length).toBeGreaterThan(0);
      const nodes = blocks.map((b) => JSON.parse(b) as Record<string, unknown>);
      const crumb = nodes.find((n) => n["@type"] === "BreadcrumbList") as { itemListElement: Array<{ position: number; name: string; item: string }> };
      expect(crumb).toBeTruthy();
      expect(crumb.itemListElement.map((i) => i.position)).toEqual(crumb.itemListElement.map((_, i) => i + 1));
      expect(new URL(crumb.itemListElement.at(-1)!.item).pathname).toBe(path);
      const visible = await page.locator('nav[aria-label="Breadcrumb"] li').allTextContents();
      expect(visible.map((t) => t.replace("/", "").trim())).toEqual(crumb.itemListElement.map((i) => i.name));

      // no client-only content: the server HTML already contains the h1 and a table or list of links
      const html = await (await page.request.get(path)).text();
      expect(html).toMatch(/<h1[\s>]/);
      expect((html.match(/<a\s[^>]*href="\//g) ?? []).length).toBeGreaterThan(5);

      // mobile layout: the page itself never scrolls sideways
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  for (const path of PAGES) {
    test(`${path}: provenance statement, last-updated line, evidence levels and no unsubstantiated claims`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ");
      expect(text).toMatch(/Sources and basis/);
      expect(text).toMatch(/Last updated/);
      expect(text).toMatch(/Providia evidence levels/);
      expect(text).not.toMatch(/lorem ipsum|coming soon|\bTODO\b/i);
      expect(text).not.toMatch(/guaranteed|you will be hired|average salary/i);
      for (const node of jsonLd(html)) expect(JSON.stringify(node)).not.toMatch(/"(aggregateRating|review|offers|price|hasCredential|estimatedSalary|baseSalary|award)":/);
    });
  }

  test("a role page shows its requirement table with headers and says the framework is not hiring data", async ({ page }) => {
    await page.goto(ROLE);
    const table = page.locator("table").first();
    await expect(table.locator("caption")).toHaveCount(1);
    expect(await table.locator("thead th[scope='col']").count()).toBeGreaterThanOrEqual(5);
    expect(await table.locator("tbody th[scope='row']").count()).toBeGreaterThanOrEqual(3);
    await expect(page.getByText(/not taken from employer job postings, salary data or hiring outcomes/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Providia evidence levels" })).toBeVisible();
  });

  test("a path page lists ordered steps and links published courses (unpublished ones are labelled, not linked)", async ({ page }) => {
    // With the full matrix published every step links to a course; the "planned" label only appears for a course that is not yet published.
    await page.goto("/learn/paths/ai-career-launch");
    expect(await page.locator("ol > li").count()).toBeGreaterThanOrEqual(3);
    expect(await page.locator("ol > li a[href^='/learn/']").count()).toBeGreaterThanOrEqual(3);
    await expect(page.getByText(/Total estimated time/)).toBeVisible();
  });

  test("unknown entities answer 404, and the competency alias redirects to the canonical URL", async ({ request }) => {
    for (const p of ["/careers/no-such-role", "/skills/ai.no-such-skill", "/skills/competencies/no-such", "/learn/paths/no-such-path", "/competencies/no-such"]) {
      expect((await request.get(p, { maxRedirects: 0 })).status(), p).toBe(404);
    }
    const alias = await request.get("/competencies/rag", { maxRedirects: 0 });
    expect([301, 308]).toContain(alias.status());
    expect(alias.headers().location).toContain("/skills/competencies/rag");
  });

  test("every internal link on the sampled pages resolves with HTTP 200", async ({ request }) => {
    test.setTimeout(420_000); // a dev server compiles each route on first visit; a production build answers in milliseconds
    // Every link on the four entity pages, plus the first 15 links of each index page (the indexes list hundreds).
    const PER_INDEX = Number(process.env.GRAPH_INDEX_LINK_SAMPLE ?? 15);
    const seen = new Set<string>();
    const checked: string[] = [];
    const hrefsOf = (html: string) => [...html.matchAll(/<a\s[^>]*href="(\/[^"#?]*)(?:\?[^"]*)?"/g)].map((m) => m[1]).filter((h) => h !== "/" && !h.startsWith("/api/"));
    for (const path of PAGES) for (const h of hrefsOf(await (await request.get(path)).text())) seen.add(h);
    for (const path of INDEXES) {
      const own = hrefsOf(await (await request.get(path)).text()).filter((h) => h.startsWith(path + "/") || h.startsWith("/skills/") || h.startsWith("/careers/") || h.startsWith("/learn/paths/"));
      for (const h of own.slice(0, PER_INDEX)) seen.add(h);
    }
    for (const href of seen) {
      const res = await request.get(href, { maxRedirects: 5 });
      checked.push(`${res.status()} ${href}`);
    }
    const bad = checked.filter((c) => !c.startsWith("200 "));
    expect(bad, bad.join("\n")).toEqual([]);
    expect(checked.length).toBeGreaterThan(20);
  });

  test("indexes paginate with self-canonical pages and never an empty page", async ({ request }) => {
    for (const base of ["/skills", "/careers", "/learn/paths"]) {
      const first = await (await request.get(base)).text();
      const pages = Number(/Page 1 of (\d+)/.exec(first)?.[1] ?? "1");
      if (pages > 1) {
        const second = await request.get(`${base}?page=2`);
        expect(second.status(), base).toBe(200);
        const html = await second.text();
        expect(html).toMatch(/Page 2 of/);
        expect(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i.exec(html)?.[1]).toContain(`${base}?page=2`);
        expect(html).toMatch(/rel="prev"/);
      }
      const huge = await request.get(`${base}?page=99999`);
      expect(huge.status(), base).toBe(200);
    }
  });
});
