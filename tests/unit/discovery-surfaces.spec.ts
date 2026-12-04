import { expect, test } from "@playwright/test";
import robots from "../../src/app/robots";
import { buildEntityIndex, liveSwitch } from "../../src/lib/discovery/entities";
import { everyTypeLive } from "../../src/lib/discovery/flags";
import { AI_SEARCH_AGENTS, AI_TRAINING_AGENTS, AI_USER_AGENTS, buildRobots, trainingPolicy } from "../../src/lib/discovery/crawlers";
import { FEEDS, feedAvailable, renderAtomFeed, renderJsonFeed, selectFeedItems } from "../../src/lib/discovery/feeds";
import { jsonLdFor, serializeJsonLd, validateJsonLd } from "../../src/lib/discovery/jsonld";
import { SITEMAP_CHUNK, buildEntitySitemaps, buildSitemapSet, renderSitemapIndex, renderUrlset } from "../../src/lib/discovery/sitemaps";
import { opp, testSource, TEST_TODAY } from "../../src/lib/discovery/testing";
import { buildOpenApi } from "../../src/lib/discovery/openapi";

const SITE = "https://providia.test";
const all = everyTypeLive;
const index = () => buildEntityIndex(testSource(), { isLive: all, siteUrl: SITE });

test.describe("JSON-LD is truthful and valid", () => {
  test("every page-owning entity either yields valid markup or none, and never an unsubstantiated claim", () => {
    const idx = index();
    let produced = 0;
    for (const e of idx.entities) {
      const ld = jsonLdFor(e, idx);
      if (!e.hasOwnPage) { expect(ld).toBeNull(); continue; }
      if (!ld) continue;
      produced += 1;
      expect(validateJsonLd(ld, { url: e.canonicalUrl, siteUrl: SITE }), e.id).toEqual([]);
    }
    expect(produced).toBeGreaterThanOrEqual(8);
  });

  test("Course markup is minimal and valid: name, description, Providia as provider, no offers, ratings or credentials", () => {
    const idx = index();
    const ld = jsonLdFor(idx.byId.get("course:rag-basics")!, idx)!;
    expect(ld["@type"]).toBe("Course");
    expect(ld).toMatchObject({ name: "RAG basics", description: "Learn RAG.", provider: { "@type": "Organization", name: "Providia" }, timeRequired: "PT6H" });
    const text = JSON.stringify(ld);
    for (const banned of ["offers", "aggregateRating", "review", "hasCourseInstance", "credential", "price"]) expect(text).not.toContain(banned);
  });

  test("validator rejects each unsubstantiated claim", () => {
    const base = { "@context": "https://schema.org", "@type": "Course", name: "x", description: "y", provider: { "@type": "Organization", name: "P" }, url: `${SITE}/learn/x` };
    const check = (extra: Record<string, unknown>) => validateJsonLd({ ...base, ...extra }, { url: base.url, siteUrl: SITE });
    expect(check({})).toEqual([]);
    expect(check({ aggregateRating: { ratingValue: 5 } }).length).toBeGreaterThan(0);
    expect(check({ offers: { price: 0 } }).length).toBeGreaterThan(0);
    expect(check({ hasCredential: "x" }).length).toBeGreaterThan(0);
    expect(check({ accreditation: "x" }).length).toBeGreaterThan(0);
    expect(check({ url: `${SITE}/other` }).length).toBeGreaterThan(0);
    expect(validateJsonLd({ ...base, provider: undefined }, { url: base.url, siteUrl: SITE }).length).toBeGreaterThan(0);
  });

  test("path markup is an ordered ItemList of its courses and the programme page carries only official-page facts", () => {
    const idx = index();
    const path = jsonLdFor(idx.byId.get("path:ai-engineer-path")!, idx) as { mainEntity: { itemListElement: Array<{ position: number; url: string }> } };
    expect(path.mainEntity.itemListElement.map((i) => i.url)).toEqual([`${SITE}/learn/rag-basics`, `${SITE}/learn/rag-advanced`]);
    const programme = jsonLdFor(idx.byId.get("programme:alpha")!, idx)!;
    expect(programme["@type"]).toBe("WebPage");
    expect(programme.dateModified).toBe("2026-10-18");
    expect(JSON.stringify(programme)).toContain("https://example.org/alpha-2026");
  });

  test("serialisation cannot break out of a script tag", () => {
    const s = serializeJsonLd({ name: "</script><script>alert(1)</script> " });
    expect(s).not.toContain("</script>");
    expect(s).not.toContain("<");
    expect(JSON.parse(s).name).toContain("</script>");
  });
});

test.describe("entity sitemaps", () => {
  test("one URL per page-owning live entity, never cycles or changes, lastmod only when recorded", () => {
    const segs = buildEntitySitemaps(index(), all);
    const urls = segs.flatMap((s) => s.urls);
    expect(new Set(urls.map((u) => u.loc)).size).toBe(urls.length);
    expect(urls.some((u) => u.loc.includes("alpha-2025"))).toBe(false);
    expect(segs.map((s) => s.name)).toEqual(expect.arrayContaining(["course-1.xml", "path-1.xml", "career-1.xml", "skill-1.xml", "programme-1.xml", "guide-1.xml", "provider-1.xml"]));
    const path = urls.find((u) => u.loc.endsWith("/learn/paths/ai-engineer-path"))!;
    expect(path.lastmod).toBe("2026-09-25"); // latest review date among the courses it sequences
    expect(urls.find((u) => u.loc.endsWith("/learn/rag-basics"))!.lastmod).toBe("2026-09-20");
    expect(urls.every((u) => u.lastmod !== TEST_TODAY)).toBe(true);
  });

  test("not-live types are absent: sitemaps never list pages that are switched off", () => {
    const live = liveSwitch("programme,guide");
    const idx = buildEntityIndex(testSource(), { isLive: live, siteUrl: SITE });
    expect(buildEntitySitemaps(idx, live).map((s) => s.type).sort()).toEqual(["guide", "programme"]);
  });

  test("a noindex page is never listed even though its entity exists and renders", () => {
    const idx = buildEntityIndex(testSource({ pageVerdicts: { "path:ai-engineer-path": "noindex", "skill:ai.embeddings": "missing" } }), { isLive: all, siteUrl: SITE });
    expect(idx.byId.get("path:ai-engineer-path")!.indexable).toBe(false);
    expect(idx.byId.has("skill:ai.embeddings")).toBe(false);
    const urls = buildEntitySitemaps(idx, all).flatMap((s) => s.urls.map((u) => u.loc));
    expect(urls.some((u) => u.endsWith("/learn/paths/ai-engineer-path"))).toBe(false);
    expect(urls.some((u) => u.includes("ai.embeddings"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/learn/rag-basics"))).toBe(true);
  });

  test("paginates at the chunk size and the index lists every chunk without using page dates as file dates", () => {
    const many = Array.from({ length: SITEMAP_CHUNK + 5 }, (_, i) => opp({ id: `o-${String(i).padStart(5, "0")}`, lastVerified: i === 0 ? "2026-10-19" : "2026-10-01" }));
    const idx = buildEntityIndex(testSource({ opportunities: many, guides: [], frameworks: [], courses: [], paths: [] }), { isLive: all, siteUrl: SITE });
    const segs = buildEntitySitemaps(idx, all).filter((s) => s.type === "programme");
    expect(segs.map((s) => s.name)).toEqual(["programme-1.xml", "programme-2.xml"]);
    expect(segs[0].urls).toHaveLength(SITEMAP_CHUNK);
    expect(segs[1].urls).toHaveLength(5);
    const xml = renderSitemapIndex(segs, SITE);
    expect(xml).toContain(`<loc>${SITE}/sitemaps/entities/programme-1.xml</loc></sitemap>`);
    expect(xml).toContain(`<loc>${SITE}/sitemaps/entities/programme-2.xml</loc></sitemap>`);
    expect(xml).not.toContain("<lastmod>");
    expect(renderUrlset(segs[0].urls)).toContain("<lastmod>2026-10-19</lastmod>");
  });

  test("changing the child file by removing a URL does not assert an unchanged file date", () => {
    const urls = [{ loc: `${SITE}/opportunities/stays`, lastmod: "2026-10-18" }, { loc: `${SITE}/opportunities/expires`, lastmod: "2026-10-01" }];
    const before = { name: "programmes-1.xml", path: "/sitemaps/programmes-1.xml", group: "programmes" as const, urls };
    const after = { ...before, urls: urls.slice(0, 1) };
    expect(renderUrlset(before.urls)).toContain("/opportunities/expires");
    expect(renderUrlset(after.urls)).not.toContain("/opportunities/expires");
    for (const file of [before, after]) {
      const xml = renderSitemapIndex([file], SITE);
      expect(xml).toContain(`<loc>${SITE}/sitemaps/programmes-1.xml</loc></sitemap>`);
      expect(xml).not.toContain("<lastmod>");
    }
  });

  test("XML is escaped and an unknown lastmod is omitted rather than invented", () => {
    const xml = renderUrlset([{ loc: `${SITE}/a?x=1&y=<2>` }, { loc: `${SITE}/b`, lastmod: "2026-01-01" }]);
    expect(xml).toContain("a?x=1&amp;y=&lt;2&gt;");
    expect(xml.match(/<lastmod>/g)).toHaveLength(1);
  });

  test("the sitemap set lists legacy files first and never repeats a URL a legacy file already lists", () => {
    const idx = index();
    const legacy = [{ name: "core.xml", entries: [{ url: `${SITE}/`, lastModified: TEST_TODAY }, { url: `${SITE}/guides/how-to-apply`, lastModified: "2026-09-29" }] }, { name: "discovery.xml", entries: [{ url: `${SITE}/scholarships/for/x`, lastModified: TEST_TODAY }] }, { name: "programmes-1.xml", entries: [{ url: `${SITE}/opportunities/alpha`, lastModified: "2026-10-18" }] }];
    const files = buildSitemapSet(idx, all, legacy);
    expect(files.slice(0, 3).map((f) => f.name)).toEqual(["core.xml", "discovery.xml", "programmes-1.xml"]);
    const urls = files.flatMap((f) => f.urls.map((u) => u.loc));
    expect(new Set(urls).size).toBe(urls.length);
    expect(files.filter((f) => f.group === "entity").flatMap((f) => f.urls).some((u) => u.loc.endsWith("/opportunities/alpha") || u.loc.endsWith("/guides/how-to-apply"))).toBe(false);
    // a lastmod that was only the build date is dropped; a recorded date is kept
    const core = files.find((f) => f.name === "core.xml")!;
    expect(core.urls.find((u) => u.loc === `${SITE}/`)!.lastmod).toBeUndefined();
    expect(core.urls.find((u) => u.loc.endsWith("/guides/how-to-apply"))!.lastmod).toBe("2026-09-29");
    expect(files.find((f) => f.name === "discovery.xml")!.urls[0].lastmod).toBeUndefined();
    expect(files.find((f) => f.name === "programmes-1.xml")!.urls[0].lastmod).toBe("2026-10-18");
    const xml = renderSitemapIndex(files, SITE);
    expect(xml).toContain(`<loc>${SITE}/sitemaps/core.xml</loc></sitemap>`);
    expect(xml).toContain(`<loc>${SITE}/sitemaps/discovery.xml</loc></sitemap>`);
  });

  test("pagination holds across the whole set: every file is at most the chunk size", () => {
    const many = Array.from({ length: 25 }, (_, i) => opp({ id: `o-${String(i).padStart(3, "0")}` }));
    const idx = buildEntityIndex(testSource({ opportunities: many }), { isLive: all, siteUrl: SITE });
    const files = buildSitemapSet(idx, all, [], { chunk: 10 });
    expect(files.filter((f) => f.type === "programme").map((f) => f.urls.length)).toEqual([10, 10, 5]);
    for (const f of files) expect(f.urls.length).toBeLessThanOrEqual(10);
  });
});

test.describe("robots policy", () => {
  const groups = (r: ReturnType<typeof buildRobots>) => (Array.isArray(r.rules) ? r.rules : [r.rules]);
  const agentsOf = (g: { userAgent?: string | string[] }) => ([] as string[]).concat(g.userAgent ?? []);
  const groupFor = (r: ReturnType<typeof buildRobots>, agent: string) => groups(r).find((g) => agentsOf(g).includes(agent));

  test("search is open; APIs and admin are blocked except the public read API", () => {
    const r = buildRobots({ siteUrl: SITE, training: "disallow" });
    const star = groupFor(r, "*")!;
    expect(star.allow).toEqual(expect.arrayContaining(["/", "/api/public/"]));
    expect(star.disallow).toEqual(["/api/", "/admin"]);
    expect(([] as string[]).concat(r.sitemap ?? [])).toEqual([`${SITE}/sitemap.xml`]);
  });

  test("AI search and user-triggered agents are allowed; training agents are disallowed by default", () => {
    const r = buildRobots({ siteUrl: SITE, training: "disallow" });
    for (const a of [...AI_SEARCH_AGENTS, ...AI_USER_AGENTS]) { const g = groupFor(r, a)!; expect(g.allow).toContain("/"); expect(g.disallow).toEqual(["/api/", "/admin"]); }
    for (const a of AI_TRAINING_AGENTS) expect(groupFor(r, a)!.disallow).toBe("/");
    // Google-Extended / Applebot-Extended are control tokens: blocking them is not blocking search
    expect(AI_TRAINING_AGENTS).toEqual(expect.arrayContaining(["Google-Extended", "Applebot-Extended"]));
    expect(agentsOf(groupFor(r, "*")!)).not.toContain("Googlebot");
  });

  test("training can be allowed by an explicit owner decision, and each named group repeats the path rules", () => {
    const r = buildRobots({ siteUrl: SITE, training: "allow" });
    for (const a of AI_TRAINING_AGENTS) expect(groupFor(r, a)!.disallow).toEqual(["/api/", "/admin"]);
    expect(trainingPolicy("ALLOW")).toBe("allow");
    expect(trainingPolicy("yes please")).toBe("disallow");
    expect(trainingPolicy(undefined)).toBe("disallow");
  });

  test("only documented agent names appear and none is listed twice", () => {
    const names = groups(buildRobots({ siteUrl: SITE })).flatMap(agentsOf);
    expect(new Set(names).size).toBe(names.length);
    expect(names.sort()).toEqual(["*", "CCBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "ClaudeBot", "GPTBot", "Google-Extended", "OAI-SearchBot", "PerplexityBot", "Perplexity-User", "Applebot-Extended", "Googlebot", "Bingbot"].sort());
  });

  test("the app robots route advertises one sitemap, the /sitemap.xml index", () => {
    const names = ([] as string[]).concat(robots().sitemap ?? []);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/\/sitemap\.xml$/);
  });
});

test.describe("feeds", () => {
  const idx = () => buildEntityIndex(testSource(), { isLive: all, siteUrl: SITE });

  test("new, closing-soon and changed feeds select only what their definition says", () => {
    const i = idx();
    expect(selectFeedItems("new-opportunities", i).map((x) => x.id)).toEqual(["programme:beta-2026", "programme:alpha"]);
    expect(selectFeedItems("closing-soon", i).map((x) => x.id)).toEqual(["programme:alpha"]);
    const changed = selectFeedItems("changed-opportunities", i);
    expect(changed).toHaveLength(1);
    expect(changed[0].url).toBe(`${SITE}/opportunities/beta-2026`);
  });

  test("a stale verification is not 'new', and an unverified listing is not 'newly verified'", () => {
    const source = testSource({ opportunities: [opp({ id: "old", lastVerified: "2026-06-01" }), opp({ id: "unv", trust: "unverified", lastVerified: "2026-10-19" }), opp({ id: "past", deadline: "2026-10-01", lastVerified: "2026-10-19" })] });
    const i = buildEntityIndex(source, { isLive: all, siteUrl: SITE });
    expect(selectFeedItems("new-opportunities", i).map((x) => x.id)).toEqual(["programme:past"]);
    expect(selectFeedItems("closing-soon", i)).toEqual([]);
  });

  test("JSON Feed 1.1 and Atom render with real dates and escaped text; undated feeds have no Atom", () => {
    const i = idx();
    const def = FEEDS.find((f) => f.slug === "closing-soon")!;
    const json = renderJsonFeed(def, selectFeedItems("closing-soon", i), SITE);
    expect(json.version).toBe("https://jsonfeed.org/version/1.1");
    expect(json.items[0]).toMatchObject({ id: "programme:alpha", url: `${SITE}/opportunities/alpha`, date_modified: "2026-10-18T00:00:00Z" });
    const atom = renderAtomFeed(def, [{ id: "x:1", url: `${SITE}/a`, title: "A & <B>", summary: "s", updatedAt: "2026-10-01", type: "programme" }], SITE, TEST_TODAY);
    expect(atom).toContain("A &amp; &lt;B&gt;");
    expect(atom).toContain("<updated>2026-10-01T00:00:00Z</updated>");
    expect(FEEDS.filter((f) => !f.atom).map((f) => f.slug)).toEqual([]);
    // an entity with no recorded date stays in the JSON feed, undated, and is left out of Atom (Atom requires a date per entry)
    const undated = { id: "career:x", url: `${SITE}/careers/x`, title: "X", summary: "s", updatedAt: null, type: "career" as const };
    expect(renderJsonFeed(FEEDS.find((f) => f.slug === "careers")!, [undated], SITE).items[0]).not.toHaveProperty("date_modified");
    expect(renderAtomFeed(FEEDS.find((f) => f.slug === "careers")!, [undated], SITE, TEST_TODAY)).not.toContain("<entry>");
    const path = selectFeedItems("learning-paths", i)[0];
    expect(path.updatedAt).toBe("2026-09-25");
  });

  test("a feed exists only when its entity types are live", () => {
    const live = liveSwitch(undefined);
    expect(feedAvailable(FEEDS.find((f) => f.slug === "closing-soon")!, live)).toBe(true);
    expect(feedAvailable(FEEDS.find((f) => f.slug === "courses")!, live)).toBe(true);
    expect(feedAvailable(FEEDS.find((f) => f.slug === "courses")!, liveSwitch("-course"))).toBe(false);
    expect(feedAvailable(FEEDS.find((f) => f.slug === "newsroom")!, liveSwitch("-newsroom"))).toBe(false);
  });
});

test.describe("OpenAPI document", () => {
  test("is OpenAPI 3 and documents exactly the live collections", () => {
    const doc = buildOpenApi(SITE, liveSwitch(undefined));
    expect(doc.openapi).toMatch(/^3\./);
    const paths = Object.keys(doc.paths);
    expect(paths).toEqual(expect.arrayContaining(["/api/public/v1", "/api/public/v1/programmes", "/api/public/v1/programmes/{id}", "/api/public/v1/guides", "/api/public/v1/opportunities", "/api/public/v1/changes", "/api/public/v1/courses/{id}", "/api/public/v1/today/{id}"]));
    expect(paths.some((p) => p.includes("/courses"))).toBe(true);
    expect(paths.some((p) => p.includes("/providers"))).toBe(true); // /providers/<slug> pages exist, so the collection is published
    const full = buildOpenApi(SITE, all);
    for (const c of ["opportunities", "programmes", "providers", "careers", "skills", "courses", "lessons", "learning-paths", "guides", "newsroom", "today"]) expect(Object.keys(full.paths)).toContain(`/api/public/v1/${c}`);
    const ids = Object.values(full.paths).flatMap((p) => Object.values(p as Record<string, { operationId: string }>).map((o) => o.operationId));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
