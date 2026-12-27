import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import robots from "../../src/app/robots";
import { currentSitemapFiles } from "../../src/lib/discovery/sitemap-set";
import { AI_SEARCH_AGENTS, AI_TRAINING_AGENTS, AI_USER_AGENTS, NAMED_AGENTS, SEARCH_ENGINE_AGENTS, buildRobots } from "../../src/lib/discovery/crawlers";
import { API_PREFIX, COLLECTIONS, handleApiRequest } from "../../src/lib/discovery/api";
import { buildEntityIndex, canonicalPathFor, parseEntityId } from "../../src/lib/discovery/entities";
import { BUILT_PAGE_ROUTES, BUILT_PAGE_TYPES, ENTITY_TYPES, everyTypeLive, liveSwitch } from "../../src/lib/discovery/flags";
import { FEEDS, renderAtomFeed, renderJsonFeed, selectFeedItems } from "../../src/lib/discovery/feeds";
import { contentHash, memoryStore, planSubmission, submitIndexNow } from "../../src/lib/discovery/indexnow";
import { buildOpenApi } from "../../src/lib/discovery/openapi";
import { validateOpenApi } from "../../src/lib/discovery/openapi-check";
import { getPublicIndex, hubInputs } from "../../src/lib/discovery/public-index";
import { SITEMAP_CHUNK, buildEntitySitemaps, buildSitemapSet } from "../../src/lib/discovery/sitemaps";
import { courseWithLessons, testSource, TEST_TODAY } from "../../src/lib/discovery/testing";
import { graphVerdicts } from "../../src/lib/discovery/verdicts";
import { courseBySlug } from "../../src/lib/learn/source";
import { getPath } from "../../src/lib/learn/catalog";

const SITE = "https://providia.test";
const ROOT = join(__dirname, "../..");
const index = (overrides = {}, isLive = everyTypeLive) => buildEntityIndex(testSource(overrides), { isLive, siteUrl: SITE });

test.describe("a type is live only when its page is built", () => {
  test("every route file in the registry exists on disk, and the unbuilt type has none", () => {
    for (const [type, files] of Object.entries(BUILT_PAGE_ROUTES)) for (const f of files!) expect(existsSync(join(ROOT, f)), `${type}: ${f}`).toBe(true);
    const unbuilt = ENTITY_TYPES.filter((t) => !BUILT_PAGE_TYPES.includes(t));
    // Every entity type now has a built page. A new type without one must stay out of BUILT_PAGE_ROUTES (and so out of every machine surface).
    expect(unbuilt).toEqual([]);
  });

  test("canonical paths match the route structure (lesson, hub, edition, newsroom)", () => {
    expect(canonicalPathFor("lesson", "ai-fundamentals.rules-versus-learning")).toBe("/learn/ai-fundamentals/rules-versus-learning");
    expect(canonicalPathFor("hub", "learn-paths")).toBe("/learn/paths");
    expect(() => canonicalPathFor("hub", "competencies")).toThrow(); // /skills/competencies redirects to /skills, so it is not a hub
    expect(canonicalPathFor("edition", "2026-10-24")).toBe("/today/2026-10-24");
    expect(canonicalPathFor("newsroom", "closing-soon-2026-10-25")).toBe("/newsroom/closing-soon-2026-10-25");
    expect(() => canonicalPathFor("lesson", "nodot")).toThrow();
    expect(() => canonicalPathFor("hub", "../etc")).toThrow();
    expect(parseEntityId("lesson:ai-fundamentals.rules-versus-learning")).toEqual({ type: "lesson", key: "ai-fundamentals.rules-versus-learning" });
  });
});

test.describe("lesson entities", () => {
  const withLessons = () => index({ courses: [courseWithLessons("alpha-course", 7), courseWithLessons("beta-course", 2, { lastReviewed: "2026-10-01" })], paths: [] });

  test("one entity per lesson page, canonical to /learn/<course>/<lesson>, dated by its course's review date, linked to its course", () => {
    const idx = withLessons();
    expect(idx.byType("lesson")).toHaveLength(9);
    const l = idx.byId.get("lesson:alpha-course.lesson-3")!;
    expect(l.canonicalUrl).toBe(`${SITE}/learn/alpha-course/lesson-3`);
    expect(l.hasOwnPage && l.indexable).toBe(true);
    expect(l.updatedAt).toBe("2026-09-20");
    expect(l.updatedBasis).toMatch(/course .* last reviewed/);
    expect(l.relationships.map((r) => [r.rel, r.target.id])).toEqual([["course", "course:alpha-course"]]);
    expect(l.attributes).toMatchObject({ course: "alpha-course", lessonId: "lesson-3", position: 3, module: "Module 1", contentFingerprint: "lf-alpha-course-2" });
    expect(idx.byId.get("lesson:beta-course.lesson-1")!.updatedAt).toBe("2026-10-01");
  });

  test("a course without a lesson projection has no lesson entities, and lesson ids cannot become path tricks", () => {
    expect(index({ courses: [courseWithLessons("c", 0)] }).byType("lesson")).toHaveLength(0);
    const bad = courseWithLessons("c", 1);
    bad.lessons![0].id = "../x";
    expect(index({ courses: [bad] }).byType("lesson")).toHaveLength(0);
  });

  test("lessons are listed in their own paginated sitemap files, never past 10,000 per file, with ~200 courses x 12 lessons in one file", () => {
    const typical = index({ courses: Array.from({ length: 200 }, (_, i) => courseWithLessons(`course-${String(i).padStart(3, "0")}`, 12)), paths: [] });
    const files = buildEntitySitemaps(typical, everyTypeLive).filter((f) => f.type === "lesson");
    expect(files.map((f) => f.name)).toEqual(["lesson-1.xml"]);
    expect(files[0].urls).toHaveLength(2400);
    const huge = index({ courses: Array.from({ length: 900 }, (_, i) => courseWithLessons(`c-${String(i).padStart(4, "0")}`, 12)), paths: [] });
    const many = buildEntitySitemaps(huge, everyTypeLive).filter((f) => f.type === "lesson");
    expect(many.map((f) => f.urls.length)).toEqual([SITEMAP_CHUNK, 800]);
    expect(many.every((f) => f.urls.length <= SITEMAP_CHUNK)).toBe(true);
  });

  test("the whole set stays unique and under the cap at scale", () => {
    const idx = index({ courses: Array.from({ length: 900 }, (_, i) => courseWithLessons(`c-${String(i).padStart(4, "0")}`, 12)), paths: [] });
    const set = buildSitemapSet(idx, everyTypeLive, []);
    const urls = set.flatMap((f) => f.urls.map((u) => u.loc));
    expect(new Set(urls).size).toBe(urls.length);
    expect(set.every((f) => f.urls.length <= SITEMAP_CHUNK)).toBe(true);
  });
});

test.describe("newsroom, editions and index pages", () => {
  const source = {
    newsroom: [
      { slug: "closing-soon-2026-10-20", franchise: "closing_soon", title: "Closing soon", summary: "Three deadlines.", updatedOn: "2026-10-18", editionDate: "2026-10-20" },
      { slug: "undated-item", franchise: "skill_signal", title: "A skill signal", summary: "Evergreen.", updatedOn: null, editionDate: null },
      { slug: "edition-dated", franchise: "career_pathway", title: "A pathway", summary: "From an edition.", updatedOn: null, editionDate: "2026-10-19" },
    ],
    editions: [{ date: "2026-10-19", noNews: false, itemCount: 4 }, { date: "2026-10-18", noNews: true, itemCount: 0 }, { date: TEST_TODAY, noNews: false, itemCount: 5 }],
  };

  test("newsroom lastmod is the newest recorded fact date; with none it falls back to the edition date it was compiled for; with neither it is omitted", () => {
    const idx = index(source);
    expect(idx.byId.get("newsroom:closing-soon-2026-10-20")!.updatedAt).toBe("2026-10-18");
    expect(idx.byId.get("newsroom:edition-dated")!.updatedAt).toBe("2026-10-19");
    expect(idx.byId.get("newsroom:undated-item")!.updatedAt).toBeNull();
    const urls = buildEntitySitemaps(idx, everyTypeLive).filter((f) => f.type === "newsroom").flatMap((f) => f.urls);
    expect(urls.find((u) => u.loc.endsWith("/undated-item"))).toEqual({ loc: `${SITE}/newsroom/undated-item`, lastmod: undefined });
    expect(urls.every((u) => u.lastmod !== TEST_TODAY)).toBe(true);
  });

  test("archived editions are listed only when they carry news and are not today's (today is the /today page)", () => {
    const idx = index(source);
    expect(idx.byId.get("edition:2026-10-19")!.indexable).toBe(true);
    expect(idx.byId.get("edition:2026-10-18")!.indexable).toBe(false); // no-news edition: renders, is not offered to search engines
    expect(idx.byId.get(`edition:${TEST_TODAY}`)!.indexable).toBe(false); // duplicate of /today
    const listed = buildEntitySitemaps(idx, everyTypeLive).filter((f) => f.type === "edition").flatMap((f) => f.urls.map((u) => u.loc));
    expect(listed).toEqual([`${SITE}/today/2026-10-19`]);
    expect(idx.byId.get("edition:2026-10-19")!.updatedAt).toBe("2026-10-19");
    // the API still serves what has a page
    const api = handleApiRequest({ url: `${SITE}${API_PREFIX}/today`, headers: { get: () => null } }, ["today"], idx, everyTypeLive).body as { data: Array<{ id: string; indexable: boolean }> };
    expect(api.data.map((d) => d.id)).toEqual(["edition:2026-10-18", "edition:2026-10-19", `edition:${TEST_TODAY}`]);
    expect(api.data.map((d) => d.indexable)).toEqual([false, true, false]);
  });

  test("index pages are listed when they have something to list, with lastmod from the catalogue and none for pages with no recorded date", () => {
    const s = testSource();
    const hubs = hubInputs({ courses: s.courses, paths: s.paths, frameworks: s.frameworks, newsroom: [], todayUpdatedOn: null });
    const byKey = new Map(hubs.map((h) => [h.key, h]));
    expect(byKey.get("learn")).toMatchObject({ indexable: true, updatedAt: "2026-09-25" });
    expect(byKey.get("learn-paths")).toMatchObject({ indexable: true, updatedAt: "2026-09-25" });
    expect(byKey.get("careers")).toMatchObject({ indexable: true, updatedAt: "2026-09-01" });
    expect(byKey.get("newsroom")!.indexable).toBe(false); // nothing published: a thin page
    expect(byKey.get("newsroom")!.updatedAt).toBeNull();
    expect(byKey.get("partners")).toMatchObject({ indexable: true, updatedAt: null });
    const empty = hubInputs({ courses: [], paths: [], frameworks: [], newsroom: [], todayUpdatedOn: null });
    expect(empty.find((h) => h.key === "learn")!.indexable).toBe(false);
    const idx = index({ hubs });
    const listed = buildEntitySitemaps(idx, everyTypeLive).filter((f) => f.type === "hub").flatMap((f) => f.urls.map((u) => u.loc.replace(SITE, "")));
    expect(listed).toEqual(["/careers", "/learn", "/learn/paths", "/partners", "/partners/widgets", "/skills", "/today"]);
  });

  test("a page verdict of missing drops the entity everywhere; noindex keeps it out of machine listings but in the API", () => {
    const idx = index({ pageVerdicts: { "career:ai-engineer": "noindex", "skill:ai.embeddings": "missing" } });
    expect(idx.byId.has("skill:ai.embeddings")).toBe(false);
    expect(idx.byId.get("career:ai-engineer")!.indexable).toBe(false);
    for (const e of idx.entities) for (const r of e.relationships) expect(idx.byId.has(r.target.id), `${e.id} -> ${r.target.id}`).toBe(true);
    const planned = planSubmission(idx, everyTypeLive, new Map()).map((p) => p.url);
    expect(planned.some((u) => u.endsWith("/careers/ai-engineer"))).toBe(false);
  });
});

test.describe("IndexNow covers every meaningful change", () => {
  const plan = (idx: ReturnType<typeof index>, known: Map<string, string>) => planSubmission(idx, everyTypeLive, known).map((p) => p.url.replace(SITE, ""));
  const baseline = (overrides = {}) => new Map(planSubmission(index(overrides), everyTypeLive, new Map()).map((p) => [p.url, p.hash]));

  test("an unchanged site submits nothing, a first run submits every page-owning URL once", () => {
    const first = planSubmission(index(), everyTypeLive, new Map());
    expect(new Set(first.map((p) => p.url)).size).toBe(first.length);
    expect(plan(index(), baseline())).toEqual([]);
  });

  test("a course changing (content fingerprint, version, review date) resubmits the course and its lessons only", () => {
    const courses = (fp: string, version = "1.0.0", lastReviewed = "2026-09-20") => [courseWithLessons("rag-basics", 2, { fingerprint: fp, version, lastReviewed }), courseWithLessons("other", 2)];
    const known = baseline({ courses: courses("a"), paths: [] });
    expect(plan(index({ courses: courses("b"), paths: [] }), known)).toEqual(["/learn/rag-basics"]);
    expect(plan(index({ courses: courses("a", "1.1.0"), paths: [] }), known)).toEqual(["/learn/rag-basics"]);
    expect(plan(index({ courses: courses("a", "1.0.0", "2026-10-01"), paths: [] }), known).sort()).toEqual(["/learn/rag-basics", "/learn/rag-basics/lesson-1", "/learn/rag-basics/lesson-2"]);
    const lessonEdited = courses("a");
    lessonEdited[0].lessons![1].fingerprint = "edited";
    expect(plan(index({ courses: lessonEdited, paths: [] }), known)).toEqual(["/learn/rag-basics/lesson-2"]);
  });

  test("a learning path gaining a step or a reviewed course is resubmitted; a newsroom item changing its title is resubmitted", () => {
    const known = baseline();
    const longer = testSource().paths.map((p) => ({ ...p, steps: [...p.steps, { course: "rag-basics" }] }));
    expect(plan(index({ paths: longer }), known)).toContain("/learn/paths/ai-engineer-path");
    const news = (title: string) => ({ newsroom: [{ slug: "item-1", franchise: "closing_soon", title, summary: "s", updatedOn: "2026-10-18", editionDate: null }] });
    const knownNews = baseline(news("Closing soon"));
    expect(plan(index(news("Closing soon")), knownNews)).toEqual([]);
    expect(plan(index(news("Closing very soon")), knownNews)).toEqual(["/newsroom/item-1"]);
  });

  test("a page that becomes noindex is not submitted, and the hash ignores any evaluation timestamp", () => {
    const idx = index({ pageVerdicts: { "path:ai-engineer-path": "noindex" } });
    expect(plan(idx, new Map())).not.toContain("/learn/paths/ai-engineer-path");
    const a = index({ today: "2026-10-20" });
    const b = index({ today: "2026-10-20" });
    expect(contentHash(a.byId.get("course:rag-basics")!)).toBe(contentHash(b.byId.get("course:rag-basics")!));
  });

  test("submission runs end to end against the memory store and then goes quiet", async () => {
    const store = memoryStore();
    const calls: string[] = [];
    const fetchImpl = (async (_url: unknown, init: { body: string }) => { calls.push(init.body); return new Response("", { status: 200 }); }) as unknown as typeof fetch;
    const idx = index({ courses: [courseWithLessons("rag-basics", 2)] });
    const live = everyTypeLive;
    const first = await submitIndexNow({ index: idx, isLive: live, store, key: "abcdef0123456789", fetchImpl });
    expect(first.status).toBe("submitted");
    const second = await submitIndexNow({ index: idx, isLive: live, store, key: "abcdef0123456789", fetchImpl });
    expect(second.status === "nothing_to_submit" || second.status === "not_configured").toBe(true);
    if (second.status === "not_configured") expect(second.detail).toMatch(/public host/); // providia.test is not localhost, so this should be nothing_to_submit
    expect(calls.length).toBe(1);
  });
});

test.describe("feeds", () => {
  test("the newsroom feed lists indexable items newest first; undated items stay in JSON and out of Atom", () => {
    const idx = index({
      newsroom: [
        { slug: "a", franchise: "closing_soon", title: "A & B", summary: "s", updatedOn: "2026-10-18", editionDate: null },
        { slug: "b", franchise: "closing_soon", title: "B", summary: "s", updatedOn: "2026-10-19", editionDate: null },
        { slug: "c", franchise: "skill_signal", title: "C", summary: "s", updatedOn: null, editionDate: null },
      ],
    });
    const items = selectFeedItems("newsroom", idx);
    expect(items.map((i) => i.id)).toEqual(["newsroom:b", "newsroom:a", "newsroom:c"]);
    const def = FEEDS.find((f) => f.slug === "newsroom")!;
    expect(renderJsonFeed(def, items, SITE).items.map((i) => "date_modified" in i)).toEqual([true, true, false]);
    const atom = renderAtomFeed(def, items, SITE, TEST_TODAY);
    expect(atom.match(/<entry>/g)).toHaveLength(2);
    expect(atom).toContain("<updated>2026-10-19T00:00:00Z</updated>");
    expect(atom).toContain("A &amp; B");
    expect(atom).toContain("<author><name>Providia</name>");
  });

  test("courses, careers, skills and paths feeds exist as JSON and Atom and carry recorded dates only", () => {
    const idx = index();
    for (const slug of ["courses", "careers", "skills", "learning-paths"]) {
      const def = FEEDS.find((f) => f.slug === slug)!;
      expect(def.atom, slug).toBe(true);
      const items = selectFeedItems(slug, idx);
      expect(items.length, slug).toBeGreaterThan(0);
      for (const i of items) if (i.updatedAt) expect(i.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
      expect(items.every((i) => i.updatedAt !== TEST_TODAY)).toBe(true);
    }
    expect(selectFeedItems("courses", idx).map((i) => i.id)).toEqual(["course:rag-advanced", "course:rag-basics"]);
  });

  test("a noindex page never appears in a feed", () => {
    const idx = index({ pageVerdicts: { "path:ai-engineer-path": "noindex", "career:ai-engineer": "noindex" } });
    expect(selectFeedItems("learning-paths", idx)).toEqual([]);
    expect(selectFeedItems("careers", idx)).toEqual([]);
  });
});

test.describe("OpenAPI", () => {
  const specFor = (isLive: ReturnType<typeof liveSwitch>) => buildOpenApi(SITE, isLive);

  test("the generated document is structurally valid for the default and the full set of collections", () => {
    expect(validateOpenApi(specFor(liveSwitch(undefined)))).toEqual([]);
    expect(validateOpenApi(specFor(everyTypeLive))).toEqual([]);
    expect(validateOpenApi(specFor(liveSwitch("programme")))).toEqual([]);
  });

  test("the validator catches the faults that break client generators", () => {
    type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const doc = JSON.parse(JSON.stringify(specFor(liveSwitch(undefined)))) as Doc;
    const mutate = (fn: (d: Doc) => void) => { const d = JSON.parse(JSON.stringify(doc)); fn(d); return validateOpenApi(d).join("\n"); };
    expect(mutate((d) => { d.openapi = "2.0"; })).toMatch(/3\.0\.x/);
    expect(mutate((d) => { delete d.info.version; })).toMatch(/info/);
    expect(mutate((d) => { d.paths["/api/public/v1/programmes/{id}"].get.parameters = []; })).toMatch(/\{id\} is not declared/);
    expect(mutate((d) => { d.paths["/api/public/v1/programmes/{id}"].get.parameters[0].required = false; })).toMatch(/must be required/);
    expect(mutate((d) => { d.paths["/api/public/v1/programmes"].get.operationId = d.paths["/api/public/v1/guides"].get.operationId; })).toMatch(/duplicate operationId/);
    expect(mutate((d) => { delete d.paths["/api/public/v1/programmes"].get.responses["200"].description; })).toMatch(/needs a description/);
    expect(mutate((d) => { d.paths["/api/public/v1/programmes"].get.responses["200"].content["application/json"].schema = { $ref: "#/components/schemas/Nope" }; })).toMatch(/unresolved \$ref/);
    expect(mutate((d) => { d.components.schemas.Entity.required.push("ghost"); })).toMatch(/ghost is not declared/);
    expect(mutate((d) => { d.components.schemas.Entity.properties.id.type = "text"; })).toMatch(/unknown type/);
    expect(mutate((d) => { d.paths["api/x"] = d.paths["/api/public/v1"]; })).toMatch(/must start with/);
  });

  test("the spec matches the real route files: every documented path has a route, every collection has both", () => {
    const base = join(ROOT, "src/app/api/public/v1");
    const walk = (dir: string, prefix: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) return walk(full, `${prefix}/${name}`);
        return name === "route.ts" ? [prefix || "/"] : [];
      });
    const routes = walk(base, API_PREFIX);
    expect(routes.sort()).toEqual([API_PREFIX, `${API_PREFIX}/[collection]`, `${API_PREFIX}/[collection]/[id]`, `${API_PREFIX}/openapi.json`].sort());
    const doc = specFor(liveSwitch(undefined));
    const toTemplate = (p: string) => p.replace(/^\/api\/public\/v1\/[a-z-]+\/\{id\}$/, `${API_PREFIX}/[collection]/[id]`).replace(/^\/api\/public\/v1\/[a-z-]+$/, `${API_PREFIX}/[collection]`);
    for (const path of Object.keys(doc.paths)) expect(routes, path).toContain(path === API_PREFIX ? API_PREFIX : toTemplate(path));
    const live = Object.keys(COLLECTIONS).filter((c) => liveSwitch(undefined)({ type: COLLECTIONS[c] }));
    for (const c of live) {
      expect(Object.keys(doc.paths), c).toContain(`${API_PREFIX}/${c}`);
      expect(Object.keys(doc.paths), c).toContain(`${API_PREFIX}/${c}/{id}`);
    }
    expect(live).toEqual(expect.arrayContaining(["providers", "lessons", "newsroom", "today", "courses", "learning-paths", "careers", "skills", "competencies"]));
  });

  test("every documented list path answers 200 against the real index and every documented 404 is a problem+json", async () => {
    const idx = await getPublicIndex();
    const live = liveSwitch(undefined);
    const doc = buildOpenApi(idx.siteUrl, live);
    const headers = { get: () => null };
    for (const path of Object.keys(doc.paths)) {
      if (path.includes("{id}")) continue;
      const segments = path.replace(API_PREFIX, "").split("/").filter(Boolean);
      const r = handleApiRequest({ url: `${idx.siteUrl}${path}`, headers }, segments, idx, live);
      expect(r.status, path).toBe(200);
    }
    const missing = handleApiRequest({ url: `${idx.siteUrl}${API_PREFIX}/courses/no-such-course`, headers }, ["courses", "no-such-course"], idx, live);
    expect(missing.status).toBe(404);
    expect(missing.headers["content-type"]).toContain("application/problem+json");
  });
});

test.describe("robots policy: exact tokens", () => {
  const flat = (r: ReturnType<typeof buildRobots>) => (Array.isArray(r.rules) ? r.rules : [r.rules]);
  const agents = (r: ReturnType<typeof buildRobots>) => flat(r).flatMap((g) => ([] as string[]).concat(g.userAgent ?? []));

  test("the named agents are exactly the documented set, grouped by purpose, with no invented token", () => {
    expect([...SEARCH_ENGINE_AGENTS]).toEqual(["Googlebot", "Bingbot"]);
    expect([...AI_SEARCH_AGENTS]).toEqual(["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"]);
    expect([...AI_USER_AGENTS]).toEqual(["ChatGPT-User", "Claude-User", "Perplexity-User"]);
    expect([...AI_TRAINING_AGENTS]).toEqual(["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"]);
    expect(agents(buildRobots({ siteUrl: SITE })).sort()).toEqual(["*", ...NAMED_AGENTS].sort());
  });

  test("the owner flag decides training agents and nothing else; search, AI search and user agents never move", () => {
    const off = buildRobots({ siteUrl: SITE, training: "disallow" });
    const on = buildRobots({ siteUrl: SITE, training: "allow" });
    const rulesFor = (r: ReturnType<typeof buildRobots>, a: string) => flat(r).find((g) => ([] as string[]).concat(g.userAgent ?? []).includes(a))!;
    for (const a of ["*", ...SEARCH_ENGINE_AGENTS, ...AI_SEARCH_AGENTS, ...AI_USER_AGENTS]) expect(rulesFor(off, a), a).toEqual(rulesFor(on, a));
    for (const a of AI_TRAINING_AGENTS) {
      expect(rulesFor(off, a).disallow).toBe("/");
      expect(rulesFor(on, a).disallow).toEqual(["/api/", "/admin"]);
    }
  });

  test("with no environment flag the app route disallows training agents and lists exactly one sitemap, the index", () => {
    const prev = process.env.DISCOVERY_AI_TRAINING;
    try {
      delete process.env.DISCOVERY_AI_TRAINING;
      const group = (r: ReturnType<typeof robots>, agent: string) => flat(r as ReturnType<typeof buildRobots>).find((g) => ([] as string[]).concat(g.userAgent ?? []).includes(agent))!;
      const r = robots();
      expect(group(r, "GPTBot").disallow).toBe("/");
      expect(([] as string[]).concat(r.sitemap ?? [])).toEqual([expect.stringMatching(/\/sitemap\.xml$/)]);
      process.env.DISCOVERY_AI_TRAINING = "allow";
      expect(group(robots(), "GPTBot").disallow).toEqual(["/api/", "/admin"]);
    } finally {
      if (prev === undefined) delete process.env.DISCOVERY_AI_TRAINING; else process.env.DISCOVERY_AI_TRAINING = prev;
    }
  });
});

test.describe("the real catalogue: machine surfaces agree with the pages", () => {
  test("every listed URL is one its page answers for, and every thin page is left out", async () => {
    const idx = await getPublicIndex();
    const verdicts = graphVerdicts();
    for (const t of ["course", "lesson", "path", "career", "skill", "competency", "newsroom", "hub"] as const) expect(idx.byType(t).length, t).toBeGreaterThan(0);
    // Provider profiles remain non-indexable until their organiser has at least two distinct strictly verified programmes.
    expect(idx.byType("provider").every((provider) => !provider.indexable || Number(provider.attributes.programmeCount) >= 2)).toBe(true);

    for (const e of idx.entities.filter((x) => x.hasOwnPage)) {
      if (e.type === "course") expect(courseBySlug(e.key), e.id).toBeTruthy();
      if (e.type === "lesson") {
        const [slug, ...rest] = e.key.split(".");
        const course = courseBySlug(slug);
        expect(course?.modules.flatMap((m) => m.lessons).some((l) => l.id === rest.join(".")), e.id).toBe(true);
      }
      if (e.type === "path") expect(getPath(e.key), e.id).toBeTruthy();
      if (["career", "skill", "competency", "path"].includes(e.type)) {
        const v = verdicts[e.id];
        expect(v, `${e.id} has a page verdict`).toBeTruthy();
        expect(v, `${e.id} page exists`).not.toBe("missing");
        expect(e.indexable, `${e.id} indexable agrees with its page`).toBe(v === "ok");
      }
    }
    const lessonTotal = idx.byType("course").reduce((n, c) => n + Number(c.attributes.lessonCount), 0);
    expect(idx.byType("lesson")).toHaveLength(lessonTotal);
    for (const e of idx.entities) for (const r of e.relationships) expect(idx.byId.has(r.target.id), `${e.id} -> ${r.target.id}`).toBe(true);
  });

  test("the sitemap set lists only live, own-page, indexable entities plus the legacy files, once each, with no invented lastmod", async () => {
    const idx = await getPublicIndex();
    const files = await currentSitemapFiles();
    const byUrl = new Map(idx.entities.map((e) => [e.canonicalUrl, e]));
    const all = files.flatMap((f) => f.urls.map((u) => ({ ...u, file: f })));
    expect(new Set(all.map((u) => u.loc)).size).toBe(all.length);
    for (const u of all.filter((x) => x.file.group === "entity")) {
      const e = byUrl.get(u.loc)!;
      expect(e, u.loc).toBeTruthy();
      expect(e.hasOwnPage && e.indexable, u.loc).toBe(true);
      expect(u.lastmod ?? null, u.loc).toBe(e.updatedAt && /^\d{4}-\d{2}-\d{2}$/.test(e.updatedAt) ? e.updatedAt : e.updatedAt ? new Date(e.updatedAt).toISOString() : null);
    }
    for (const e of idx.entities.filter((x) => x.type === "lesson")) expect(all.some((u) => u.loc === e.canonicalUrl), e.id).toBe(true);
    for (const f of files) expect(f.urls.length).toBeLessThanOrEqual(SITEMAP_CHUNK);
    // the core and discovery files never advertise the build date as a modification date
    for (const f of files.filter((x) => x.group === "discovery")) expect(f.urls.every((u) => !u.lastmod)).toBe(true);
  });
});
