import { expect, test, type APIRequestContext } from "@playwright/test";
import { validateOpenApi } from "../src/lib/discovery/openapi-check";
import { validateStructuredData, visibleText } from "../src/lib/discovery/jsonld-validate";

/**
 * Discovery QA against a running server (PW_BASE_URL; a production build for exact results, a dev server works too).
 * It audits what a crawler receives, for EVERY public page type:
 *   - the sitemap index and every file it lists (unique URLs, at most 10,000 per file, each sampled URL answers 200, is indexable,
 *     self-canonical, has one h1, unique title and description, substantive text, no hreflang),
 *   - structured data: valid JSON, truthful types only, Course required properties, BreadcrumbList, matches visible content,
 *   - private pages are noindex, unknown entities answer 404 and noindex,
 *   - internal links from the sampled pages all answer 200 (no redirects, no 404s),
 *   - robots.txt, the public API + OpenAPI, and the feeds.
 * The unit-level rules live in src/lib/discovery/jsonld-validate.ts and are tested without a server in tests/unit/discovery-jsonld.spec.ts.
 * Problems are collected and reported together so one run shows everything that is wrong.
 */
test.skip(({ isMobile }) => isMobile, "server-side output does not depend on the viewport; run once");

const PER_KIND = Number(process.env.QA_PER_KIND ?? 3);
const CRAWL_CAP = Number(process.env.QA_CRAWL_CAP ?? 220);
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const pathOf = (url: string) => new URL(url).pathname;

const KINDS: Array<[string, (p: string) => boolean]> = [
  ["home", (p) => p === "/"],
  ["hub", (p) => ["/learn", "/learn/paths", "/careers", "/skills", "/newsroom", "/today", "/partners", "/partners/widgets", "/scholarships", "/guides"].includes(p)],
  ["path", (p) => /^\/learn\/paths\/[^/]+$/.test(p)],
  ["lesson", (p) => /^\/learn\/(?!paths(\/|$))[^/]+\/[^/]+$/.test(p)],
  ["course", (p) => /^\/learn\/(?!paths$)[^/]+$/.test(p)],
  ["career", (p) => /^\/careers\/[^/]+$/.test(p)],
  ["competency", (p) => /^\/skills\/competencies\/[^/]+$/.test(p)],
  ["skill", (p) => /^\/skills\/(?!competencies$)[^/]+$/.test(p)],
  ["newsroom-item", (p) => /^\/newsroom\/[^/]+$/.test(p)],
  ["edition", (p) => /^\/today\/\d{4}-\d{2}-\d{2}$/.test(p)],
  ["guide", (p) => /^\/guides\/[^/]+$/.test(p)],
  ["programme", (p) => /^\/opportunities\/[^/]+$/.test(p)],
  ["topic", (p) => /^\/scholarships\/for\/[^/]+$/.test(p)],
  ["country", (p) => /^\/scholarships\/[^/]+$/.test(p)],
];
/** Entity pages must carry JSON-LD; index pages and static pages may. Pages that render a visible breadcrumb for an entity must also emit the BreadcrumbList. */
const ENTITY_KINDS = new Set(["path", "lesson", "course", "career", "competency", "skill", "newsroom-item", "guide", "programme"]);
const BREADCRUMB_KINDS = new Set(["path", "lesson", "course", "career", "competency", "skill", "guide", "programme"]);

/**
 * Findings that exist today in pages this workstream does not own. Each is reported in docs/integration/discovery2.md with the
 * exact fix. They are listed here (not hidden) so the audit stays green for everything else; an entry that no longer reproduces
 * FAILS the run, so the list cannot go stale.
 */
const KNOWN_FINDINGS: Array<{ match: RegExp; owner: string; why: string }> = [
  { match: /^\/ \[home\]: description is \d+ characters/, owner: "src/app/(web)/page.tsx", why: "home meta description is longer than search results show" },
  { match: /^\/scholarships \[hub\]: description is \d+ characters/, owner: "src/app/(web)/scholarships/page.tsx", why: "meta description is longer than search results show" },
  { match: /^\/(about|terms) \[page\]: description is \d+ characters/, owner: "src/app/(web)/about, terms", why: "meta description is too short to describe the page" },
  { match: /^\/about \[page\]: JSON-LD: .*AboutPage name is not visible/, owner: "src/app/(web)/about/page.tsx", why: "AboutPage name differs from every visible heading" },
  { match: /^\/(careers|skills|learn\/paths) \[hub\]: JSON-LD: .*CollectionPage name is not visible/, owner: "src/components/web/graph/lists.tsx", why: "CollectionPage.name ('Career roles on Providia', 'Skills on Providia, by competency', 'Providia learning paths') is not the page title or h1" },
  { match: /^\/partners \[hub\]: description is \d+ characters/, owner: "src/app/(web)/partners/page.tsx", why: "meta description is longer than search results show" },
  { match: /\[programme\]: JSON-LD: .*about\.funder: makes a claim/, owner: "src/app/(web)/opportunities/[programme]/page.tsx", why: "MonetaryGrant.funder asserts the organiser funds the grant; the organiser name is not stated on the page in that form" },
  { match: /\[programme\]: JSON-LD: .*crumb ".*" is missing or not visible/, owner: "src/app/(web)/opportunities/[programme]/page.tsx", why: "BreadcrumbList (Opportunities, category, programme) differs from the visible breadcrumb (Scholarships, country, programme)" },
];
const kindOf = (path: string) => KINDS.find(([, test]) => test(path))?.[0] ?? "page";

async function readSitemaps(request: APIRequestContext) {
  const index = await request.get("/sitemap.xml");
  expect(index.status()).toBe(200);
  const indexXml = await index.text();
  expect(indexXml, "/sitemap.xml must be a sitemap index").toContain("<sitemapindex");
  const files: Array<{ path: string; urls: string[] }> = [];
  for (const loc of locs(indexXml)) {
    const res = await request.get(pathOf(loc));
    expect(res.status(), loc).toBe(200);
    const xml = await res.text();
    expect(xml, loc).toContain("<urlset");
    files.push({ path: pathOf(loc), urls: locs(xml) });
  }
  return { indexXml, files };
}

/** GET without redirects, retrying a transport error (a dev server can drop a connection while it compiles). */
async function probe(request: APIRequestContext, path: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request.get(path, { maxRedirects: 0 });
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
}

const sample = <T,>(xs: T[], n: number) => {
  if (xs.length <= n) return xs;
  const step = (xs.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => xs[Math.round(i * step)]);
};

test.describe("discovery QA", () => {
  test("robots.txt: one sitemap (the index), search allowed, AI search and user agents allowed, training agents follow the owner flag", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    const lines = body.split(/\r?\n/);
    expect(lines.filter((l) => /^sitemap:/i.test(l))).toHaveLength(1);
    expect(body).toMatch(/Sitemap: .*\/sitemap\.xml\s*$/im);
    const groups = body.split(/\r?\n\s*\r?\n/).map((g) => g.split(/\r?\n/).filter(Boolean));
    const groupOf = (agent: string) => groups.find((g) => g.some((l) => l.toLowerCase() === `user-agent: ${agent.toLowerCase()}`));
    for (const agent of ["*", "Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot"]) {
      const g = groupOf(agent);
      expect(g, `${agent} has a group`).toBeTruthy();
      expect(g!.join("\n"), agent).toMatch(/Allow: \/\s*$/m);
      expect(g!.join("\n"), agent).not.toMatch(/Disallow: \/\s*$/m);
      expect(g!.join("\n"), agent).toMatch(/Disallow: \/api\//);
    }
    const allowTraining = (process.env.DISCOVERY_AI_TRAINING ?? "").toLowerCase() === "allow";
    for (const agent of ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"]) {
      const g = groupOf(agent)!.join("\n");
      if (allowTraining) expect(g, agent).not.toMatch(/Disallow: \/\s*$/m);
      else expect(g, agent).toMatch(/Disallow: \/\s*$/m);
    }
  });

  test("private and unknown pages: noindex, and an unknown entity is a real 404", async ({ request }) => {
    for (const path of ["/app", "/app/learn", "/app/today", "/app/me", "/admin", "/onboarding", "/r/example"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      const html = res.status() < 300 ? await res.text() : "";
      const noindex = /noindex/i.test(res.headers()["x-robots-tag"] ?? "") || /<meta[^>]+name="robots"[^>]+noindex/i.test(html);
      expect(noindex || res.status() >= 300, `${path} must be noindex (status ${res.status()})`).toBe(true);
    }
    for (const path of ["/learn/no-such-course-xyz", "/learn/ai-fundamentals/no-such-lesson", "/skills/ai.no-such-skill", "/careers/no-such-role", "/skills/competencies/no-such", "/newsroom/no-such-item", "/today/1999-01-01", "/today/not-a-date", "/opportunities/no-such-programme-xyz"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(404);
      const html = await res.text();
      expect(/noindex/i.test(res.headers()["x-robots-tag"] ?? "") || /<meta[^>]+name="robots"[^>]+noindex/i.test(html), `${path} 404 is noindex`).toBe(true);
    }
  });

  test("sitemap index: files are unique and capped, every page type is sampled and passes the page audit, and internal links resolve", async ({ request }) => {
    test.setTimeout(900_000);
    const { files } = await readSitemaps(request);
    const all = files.flatMap((f) => f.urls);
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all).size, "no URL appears in two sitemap files or twice in one").toBe(all.length);
    for (const f of files) expect(f.urls.length, `${f.path} stays at or under 10,000 URLs`).toBeLessThanOrEqual(10_000);
    const siteOrigin = new URL(all[0]).origin;

    const byKind = new Map<string, string[]>();
    for (const url of all) byKind.set(kindOf(pathOf(url)), [...(byKind.get(kindOf(pathOf(url))) ?? []), pathOf(url)]);
    // Index pages are few and each one matters, so every one is audited; other types are sampled.
    const chosen = [...byKind.entries()].flatMap(([kind, paths]) => (kind === "hub" ? paths : sample(paths, kind === "page" ? PER_KIND * 2 : PER_KIND)));
    // The page types the audit must reach (a type with no URL in the sitemap yet is reported, not silently skipped).
    const required = ["hub", "course", "lesson", "path", "career", "skill", "competency", "newsroom-item", "guide", "programme"];
    const missing = required.filter((k) => !byKind.has(k));
    expect(missing, `page types with no URL in the sitemap: ${missing.join(", ")}`).toEqual([]);
    for (const extra of ["/", "/about", "/methodology"]) if (!chosen.includes(extra)) chosen.push(extra);

    const problems: string[] = [];
    const titles = new Map<string, string>();
    const descriptions = new Map<string, string>();
    const links = new Map<string, string>();
    const jsonLdTypesByKind = new Map<string, Set<string>>();

    for (const path of chosen) {
      const kind = kindOf(path);
      const res = await probe(request, path);
      if (res.status() !== 200) {
        problems.push(`${path}: status ${res.status()}`);
        continue;
      }
      const html = await res.text();
      const where = `${path} [${kind}]`;
      const robotsMeta = /<meta[^>]+name="robots"[^>]+content="([^"]*)"/i.exec(html)?.[1] ?? "";
      if (/noindex/i.test(res.headers()["x-robots-tag"] ?? "") || /noindex/i.test(robotsMeta)) problems.push(`${where}: listed in a sitemap but noindex`);
      const canonical = /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i.exec(html)?.[1];
      if (!canonical) problems.push(`${where}: no canonical`);
      else if (new URL(canonical, siteOrigin).pathname !== path) problems.push(`${where}: canonical points to ${canonical}`);
      else if (new URL(canonical, siteOrigin).search) problems.push(`${where}: canonical carries a query string`);
      const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
      if (h1s !== 1) problems.push(`${where}: ${h1s} h1 elements`);
      const title = /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1]?.trim();
      const description = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(html)?.[1]?.trim();
      if (!title) problems.push(`${where}: no title`);
      else if (titles.has(title)) problems.push(`${where}: duplicate title with ${titles.get(title)}`);
      else titles.set(title, path);
      if (!description) problems.push(`${where}: no meta description`);
      else {
        // Search engines show roughly 120-160 characters; below 50 says nothing, above 200 is cut.
        if (description.length < 50 || description.length > 200) problems.push(`${where}: description is ${description.length} characters`);
        if (descriptions.has(description)) problems.push(`${where}: duplicate description with ${descriptions.get(description)}`);
        else descriptions.set(description, path);
      }
      if (/<link[^>]+hreflang=/i.test(html)) problems.push(`${where}: hreflang present on a single-locale site`);
      if (!/<html[^>]+lang="en/i.test(html)) problems.push(`${where}: html lang is not en`);
      const text = visibleText(html);
      // Thin-page rule: indexable pages carry real text and lead somewhere.
      if (text.length < 400) problems.push(`${where}: thin page, ${text.length} characters of visible text`);
      const internal = [...html.matchAll(/<a\s[^>]*href="([^"#]*)(?:#[^"]*)?"/g)].map((m) => m[1]).filter((h) => h.startsWith("/") && !h.startsWith("//"));
      if (new Set(internal).size < 3) problems.push(`${where}: fewer than 3 internal links`);
      for (const href of internal) if (!links.has(href)) links.set(href, path);

      const report = validateStructuredData(html, { url: `${siteOrigin}${path}`, siteUrl: siteOrigin, expectJsonLd: ENTITY_KINDS.has(kind), expectBreadcrumb: BREADCRUMB_KINDS.has(kind) });
      for (const problem of report.problems) problems.push(`${where}: JSON-LD: ${problem}`);
      jsonLdTypesByKind.set(kind, new Set([...(jsonLdTypesByKind.get(kind) ?? []), ...report.types]));

      // Every breadcrumb URL must itself resolve.
      for (const block of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
        for (const crumb of block[1].matchAll(/"item":"([^"]+)"/g)) links.set(pathOf(crumb[1]), `${path} (breadcrumb)`);
      }
    }

    // Internal link crawl: every internal link found on the sampled pages answers 200 with no redirect. Private areas and
    // API routes are skipped (they are noindex or auth-gated by design).
    const skip = /^\/(app|admin|auth|join|onboarding|api|r|embed)(\/|$)|^\/_next\//;
    const toCheck = [...links.entries()].filter(([href]) => !skip.test(href)).slice(0, CRAWL_CAP);
    const dead: string[] = [];
    for (const [href, from] of toCheck) {
      const res = await probe(request, href);
      if (res.status() !== 200) dead.push(`${href} (linked from ${from}) -> ${res.status()}`);
    }
    for (const d of dead) problems.push(`dead or redirecting internal link: ${d}`);

    test.info().annotations.push({ type: "audited", description: `${chosen.length} pages, ${toCheck.length} unique internal links; JSON-LD types: ${JSON.stringify(Object.fromEntries([...jsonLdTypesByKind].map(([k, v]) => [k, [...v].sort()])))}` });
    const known = KNOWN_FINDINGS.map((k) => ({ ...k, hits: problems.filter((p) => k.match.test(p)) }));
    const unexpected = problems.filter((p) => !known.some((k) => k.match.test(p)));
    const stale = known.filter((k) => !k.hits.length).map((k) => `known finding no longer reproduces, remove it from KNOWN_FINDINGS: ${k.owner}: ${k.why}`);
    test.info().annotations.push({ type: "known-findings", description: known.filter((k) => k.hits.length).map((k) => `${k.owner}: ${k.why} (${k.hits.length})`).join(" | ") });
    expect([...unexpected, ...stale], [...unexpected, ...stale].join("\n")).toEqual([]);
  });

  test("public API and OpenAPI: valid document, documented routes answer, every url resolves", async ({ request }) => {
    test.setTimeout(300_000);
    const spec = await request.get("/api/public/v1/openapi.json");
    expect(spec.status()).toBe(200);
    const doc = (await spec.json()) as { paths: Record<string, unknown> };
    expect(validateOpenApi(doc)).toEqual([]);
    const index = (await (await request.get("/api/public/v1")).json()) as { collections: Array<{ name: string; count: number }> };
    for (const c of index.collections) {
      expect(Object.keys(doc.paths), c.name).toContain(`/api/public/v1/${c.name}`);
      const list = await request.get(`/api/public/v1/${c.name}?page_size=2`);
      expect(list.status(), c.name).toBe(200);
      const body = (await list.json()) as { data: Array<{ id: string; url: string; indexable: boolean; has_own_page: boolean; api_url: string }>; meta: { total_items: number } };
      expect(body.meta.total_items, c.name).toBe(c.count);
      for (const d of body.data) {
        if (d.has_own_page) expect((await request.get(pathOf(d.url), { maxRedirects: 0 })).status(), `${c.name} ${d.id} ${d.url}`).toBe(200);
        expect((await request.get(pathOf(d.api_url))).status(), d.api_url).toBe(200);
      }
    }
    for (const path of Object.keys(doc.paths)) expect(index.collections.some((c) => path === "/api/public/v1" || path.startsWith(`/api/public/v1/${c.name}`)), path).toBe(true);
  });

  test("feeds: JSON Feed and Atom are well-formed, dated from recorded dates, and their URLs resolve", async ({ request }) => {
    test.setTimeout(300_000);
    for (const slug of ["new-opportunities", "changed-opportunities", "closing-soon", "careers", "skills", "courses", "learning-paths", "newsroom"]) {
      const json = await request.get(`/feeds/${slug}.json`);
      expect(json.status(), slug).toBe(200);
      const feed = (await json.json()) as { version: string; items: Array<{ id: string; url: string; date_modified?: string }> };
      expect(feed.version).toBe("https://jsonfeed.org/version/1.1");
      for (const item of sample(feed.items, 2)) expect((await request.get(pathOf(item.url), { maxRedirects: 0 })).status(), `${slug} ${item.url}`).toBe(200);
      const atom = await request.get(`/feeds/${slug}.atom`);
      expect(atom.status(), slug).toBe(200);
      const xml = await atom.text();
      expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
      expect(xml).toMatch(/<author><name>Providia<\/name>/);
      const entries = xml.match(/<entry>/g)?.length ?? 0;
      expect(xml.match(/<entry>[\s\S]*?<updated>/g)?.length ?? 0, `${slug}: every Atom entry has an updated date`).toBe(entries);
      expect(entries, `${slug}: Atom lists exactly the dated JSON items`).toBe(feed.items.filter((i) => i.date_modified).length);
      for (const item of feed.items) if (item.date_modified) expect(Number.isFinite(Date.parse(item.date_modified)), `${slug} ${item.id}`).toBe(true);
    }
    expect((await request.get("/newsroom/feed.xml")).status()).toBe(200);
  });
});
