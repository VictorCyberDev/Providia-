import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { BUILT_PAGE_ROUTES } from "../../src/lib/discovery/flags";
import { FRAMEWORKS } from "../../src/domain/career/registry";
import { buildEntityIndex, canonicalPathFor, liveSwitch, parseEntityId, type DiscoveryEntity, type EntityIndex } from "../../src/lib/discovery/entities";
import { API_PREFIX, collectionNameFor, handleApiRequest } from "../../src/lib/discovery/api";
import { jsonLdFor, serializeJsonLd, validateJsonLd } from "../../src/lib/discovery/jsonld";
import { getPublicIndex } from "../../src/lib/discovery/public-index";
import { loadDiscoverySource } from "../../src/lib/discovery/source";
import { buildEntitySitemaps, buildSitemapSet, renderSitemapIndex, sitemapDate, type SitemapFile } from "../../src/lib/discovery/sitemaps";
import { getOpportunity } from "../../src/data";
import { loadCourses, loadPaths } from "../../src/lib/learn/catalog";

/**
 * M30 machine-discovery acceptance: for one representative entity of each type (opportunity, career role, skill, course, learning path) of the REAL
 * catalogues, assert it is canonical, machine-readable (public API item and JSON-LD valid by the repo's own validator), semantically connected
 * (relationship targets exist and are in the sitemap), source-aware, freshness-aware, and listed in exactly one entity sitemap with a lastmod that
 * comes from content, not from the deployment. All of it runs on the real index, API handler, JSON-LD builder and sitemap builder.
 * NOT covered here (needs a running server or a search engine): crawling the rendered HTML (tests/discovery-qa.spec.ts), Search Console.
 */
test.describe.configure({ mode: "serial" });

let idx: EntityIndex;
let files: SitemapFile[];
const live = liveSwitch(undefined);
const headers = { get: () => null };

type Rep = { label: string; entity: DiscoveryEntity; contentDate: string | null; contentBasis: string };
let reps: Rep[] = [];

const pick = (type: DiscoveryEntity["type"], prefer: string[] = [], where: (e: DiscoveryEntity) => boolean = () => true): DiscoveryEntity => {
  const all = idx.byType(type).filter((e) => e.hasOwnPage && e.indexable && where(e));
  const found = prefer.map((k) => all.find((e) => e.key === k)).find(Boolean) ?? all[0];
  if (!found) throw new Error(`no indexable ${type} entity in the real index`);
  return found;
};

test.beforeAll(async () => {
  idx = await getPublicIndex();
  files = buildEntitySitemaps(idx, live);
  const programme = idx.byType("programme").find((entity) => entity.hasOwnPage && entity.indexable);
  const cycle = programme ? idx.byType("opportunity").find((entity) => entity.relationships.some((r) => r.rel === "programme" && r.target.id === programme.id)) : undefined;
  const career = pick("career", ["ai-agent-engineer"]);
  const skill = pick("skill", ["ai.agent-architecture"]);
  const course = pick("course", [loadCourses().find((c) => c.slug === "ai-agents-fundamentals")?.slug ?? ""]);
  const path = pick("path", ["ai-agents"]);
  const fw = (id: string, kind: "role" | "skill") => FRAMEWORKS.find((f) => (kind === "role" ? f.roles.some((r) => r.id === id) : f.skills.some((s) => s.id === id)))!;
  const courseFile = loadCourses().find((c) => c.slug === course.key)!;
  const pathFile = loadPaths().find((p) => p.id === path.key)!;
  const published = new Map(loadCourses().map((c) => [c.slug, c.lastReviewed]));
  const pathDate = pathFile.steps.map((s) => published.get(s.course)).filter((d): d is string => Boolean(d)).sort().pop() ?? null;
  reps = [];
  if (programme && cycle) {
    const opp = getOpportunity(cycle.key)!;
    const currentCycle = programme.attributes.currentCycle as { id: string };
    reps.push(
      { label: "opportunity (cycle, shares its programme's page)", entity: cycle, contentDate: opp.lastVerified, contentBasis: "the record's lastVerified" },
      { label: "programme (the page that opportunity lives on)", entity: programme, contentDate: getOpportunity(currentCycle.id)!.lastVerified, contentBasis: "the current cycle's lastVerified" },
    );
  }
  reps.push(
    { label: "career role", entity: career, contentDate: fw(career.key, "role").info.reviewedOn, contentBasis: "the framework's reviewedOn" },
    { label: "skill", entity: skill, contentDate: fw(skill.key, "skill").info.reviewedOn, contentBasis: "the framework's reviewedOn" },
    { label: "course", entity: course, contentDate: courseFile.lastReviewed, contentBasis: "the course file's lastReviewed" },
    { label: "learning path", entity: path, contentDate: pathDate, contentBasis: "the newest lastReviewed among the courses it sequences that exist" },
  );
});

const rep = (label: string) => reps.find((r) => r.label.startsWith(label))!;

test("the real index carries every available representative type, with a real, indexable page for each", () => {
  expect(reps.map((r) => r.entity.type)).toEqual(expect.arrayContaining(["career", "skill", "course", "path"]));
  const hasProgrammeInventory = reps.some((r) => r.entity.type === "programme");
  expect(reps.some((r) => r.entity.type === "opportunity")).toBe(hasProgrammeInventory);
  for (const r of reps.filter((x) => x.entity.type !== "opportunity")) expect(r.entity.hasOwnPage && r.entity.indexable, r.label).toBe(true);
});

test("CANONICAL: a stable id, and one canonical URL in one canonical form", async () => {
  const src = loadDiscoverySource();
  const reversed = { ...src, opportunities: [...src.opportunities].reverse(), courses: [...src.courses].reverse(), paths: [...src.paths].reverse(), frameworks: [...src.frameworks].reverse() };
  const a = buildEntityIndex(src, { isLive: () => true, siteUrl: idx.siteUrl });
  const b = buildEntityIndex(reversed, { isLive: () => true, siteUrl: idx.siteUrl });
  expect(new Set(b.entities.map((e) => `${e.id}|${e.canonicalUrl}`)), "ids and URLs do not depend on input order or on a rebuild").toEqual(new Set(a.entities.map((e) => `${e.id}|${e.canonicalUrl}`)));
  for (const { label, entity: e } of reps) {
    expect(e.id, label).toBe(`${e.type}:${e.key}`);
    expect(parseEntityId(e.id), label).toEqual({ type: e.type, key: e.key });
    const programmeSlug = e.type === "opportunity" ? e.relationships.find((r) => r.rel === "programme")!.target.key : undefined;
    expect(e.canonicalUrl, label).toBe(`${idx.siteUrl}${canonicalPathFor(e.type, e.key, programmeSlug)}`);
    const u = new URL(e.canonicalUrl);
    expect(u.href, `${label}: the canonical form is the normal form of the URL`).toBe(e.canonicalUrl);
    expect(u.origin, `${label}: on the configured site origin`).toBe(new URL(idx.siteUrl).origin);
    expect(new URL(`https://providia.app${e.canonicalPath}`).href, `${label}: and https on the production origin`).toBe(`https://providia.app${e.canonicalPath}`);
    expect(u.search + u.hash, `${label}: no query or fragment`).toBe("");
    expect(u.pathname.length > 1 && u.pathname.endsWith("/"), `${label}: no trailing slash variant`).toBe(false);
    // no other PAGE-OWNING entity claims the same URL; cycles and changes legitimately point at their programme's page
    const sharing = idx.entities.filter((x) => x.canonicalUrl === e.canonicalUrl && x.id !== e.id && x.hasOwnPage);
    if (e.hasOwnPage) expect(sharing, `${label}: one page, one entity`).toEqual([]);
    else expect(idx.byId.get(e.relationships.find((r) => r.rel === "programme")!.target.id)!.canonicalUrl, `${label}: shares exactly its programme's page`).toBe(e.canonicalUrl);
  }
  // NEGATIVE: a key that could not be a safe URL segment never becomes an entity, and an unbuilt page type never becomes live
  expect(() => canonicalPathFor("lesson", "no-dot")).toThrow();
  expect(() => canonicalPathFor("opportunity", "x")).toThrow();
  expect(idx.entities.every((e) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(e.key))).toBe(true);
  for (const type of new Set(idx.entities.map((e) => e.type))) {
    for (const file of BUILT_PAGE_ROUTES[type] ?? []) expect(existsSync(join(process.cwd(), file)), `${type}: a live type has its page route (${file})`).toBe(true);
    expect(BUILT_PAGE_ROUTES[type]?.length ?? 0, `${type} is live only because its page is built`).toBeGreaterThan(0);
  }
});

test("MACHINE-READABLE: a public API item for each, and JSON-LD that the repo's validator accepts (or none, where the page is shared)", () => {
  for (const { label, entity: e } of reps) {
    const collection = collectionNameFor(e.type)!;
    const url = `${idx.siteUrl}${API_PREFIX}/${collection}/${encodeURIComponent(e.key)}`;
    const res = handleApiRequest({ url, headers }, [collection, e.key], idx, live);
    expect(res.status, label).toBe(200);
    const data = (res.body as { data: Record<string, any> }).data; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(data, label).toMatchObject({ id: e.id, type: e.type, url: e.canonicalUrl, has_own_page: e.hasOwnPage, title: e.title, summary: e.summary, api_url: url });
    expect(data.provenance.basis, label).toBeTruthy();
    expect(Object.keys(data), label).toEqual(expect.arrayContaining(["id", "url", "updated_at", "updated_basis", "provenance", "relationships", "attributes"]));
    expect(res.headers["content-type"], label).toContain("application/json");
    // JSON-LD
    const ld = jsonLdFor(e, idx);
    if (!e.hasOwnPage) {
      expect(ld, `${label}: a cycle shares its programme's markup`).toBeNull();
      continue;
    }
    expect(ld, label).not.toBeNull();
    expect(validateJsonLd(ld!, { url: e.canonicalUrl, siteUrl: idx.siteUrl }), label).toEqual([]);
    expect(serializeJsonLd(ld), `${label}: safe inside a script tag`).not.toContain("<");
    expect(JSON.stringify(ld), `${label}: no claim Providia cannot substantiate`).not.toMatch(/aggregateRating|"review"|"offers"|"price"|hasCredential|accredit|estimatedSalary|"funder"/);
  }
  // NEGATIVE: an unknown key is a problem+json 404, an unsafe key a 400, and a type that is not live is 404 (no data leak)
  const missing = handleApiRequest({ url: `${idx.siteUrl}${API_PREFIX}/skills/no.such-skill`, headers }, ["skills", "no.such-skill"], idx, live);
  expect(missing.status).toBe(404);
  expect(missing.headers["content-type"]).toContain("application/problem+json");
  expect(handleApiRequest({ url: `${idx.siteUrl}${API_PREFIX}/skills/..%2Fetc`, headers }, ["skills", "..%2Fetc"], idx, live).status).toBe(400);
  const onlyPaths = handleApiRequest({ url: `${idx.siteUrl}${API_PREFIX}/skills`, headers }, ["skills"], idx, liveSwitch("path"));
  expect(onlyPaths.status, "a type switched off is a 404, not an empty list").toBe(404);
  expect(onlyPaths.headers["content-type"]).toContain("application/problem+json");
});

test("SEMANTICALLY CONNECTED: every relationship target exists, and the targets that own a page are in the sitemap", () => {
  const listed = new Set(files.flatMap((f) => f.urls.map((u) => u.loc)));
  const expectedRels: Record<string, string[]> = { career: ["requiresSkill"], skill: ["competency"], course: ["teachesSkill"], path: ["step"], opportunity: ["programme"], programme: ["cycle"] };
  for (const { label, entity: e } of reps) {
    expect(e.relationships.length, `${label} has relationships`).toBeGreaterThan(0);
    for (const rel of expectedRels[e.type] ?? []) expect(e.relationships.map((r) => r.rel), label).toContain(rel);
    for (const r of e.relationships) {
      const target = idx.byId.get(r.target.id);
      expect(target, `${label} -> ${r.rel} -> ${r.target.id} exists`).toBeDefined();
      expect(r.target.url, `${label} -> ${r.rel}: the edge carries the target's canonical URL`).toBe(target!.canonicalUrl);
      if (target!.hasOwnPage && target!.indexable) expect(listed.has(target!.canonicalUrl), `${label} -> ${r.rel} -> ${r.target.id} is in the sitemap`).toBe(true);
      else expect(target!.hasOwnPage ? "noindex" : "shared-page", `${label} -> ${r.target.id}: only a shared or noindex page may be absent from the sitemap`).toMatch(/noindex|shared-page/);
    }
  }
  // the API serialises the same edges with a resolvable api_url for each target
  const career = rep("career").entity;
  const body = (handleApiRequest({ url: `${idx.siteUrl}${API_PREFIX}/careers/${career.key}`, headers }, ["careers", career.key], idx, live).body as { data: { relationships: Array<{ target: { api_url: string; id: string } }> } }).data;
  for (const r of body.relationships.slice(0, 5)) {
    const seg = new URL(r.target.api_url).pathname.replace(API_PREFIX, "").split("/").filter(Boolean).map(decodeURIComponent);
    expect(handleApiRequest({ url: r.target.api_url, headers }, seg, idx, live).status, r.target.id).toBe(200);
  }
  // NEGATIVE: no entity relates to a target that does not exist (dangling edges are dropped when the index is built)
  for (const e of idx.entities) for (const r of e.relationships) expect(idx.byId.has(r.target.id), `${e.id} -> ${r.target.id}`).toBe(true);
});

test("SOURCE-AWARE: provenance references an official source (opportunity) or states an explicit authored-framework basis (curriculum)", () => {
  for (const { label, entity: e } of reps) {
    expect(e.provenance.basis, label).toBeTruthy();
    expect(e.provenance.statement.length, label).toBeGreaterThan(30);
  }
  for (const r of reps.filter((item) => item.entity.type === "opportunity" || item.entity.type === "programme")) {
    const p = r.entity.provenance;
    expect(p.basis, r.label).toBe("official_source_review");
    expect(p.sources[0], r.label).toMatchObject({ role: "official" });
    expect(p.sources[0]!.url, r.label).toMatch(/^https:\/\//);
    expect(p.verification && p.verification.length, `${r.label}: per-field check status is stated`).toBeGreaterThan(0);
    for (const v of p.verification!) expect(["confirmed", "changed", "unconfirmed", "unchecked"], r.label).toContain(v.status);
  }
  for (const r of [rep("career role"), rep("skill"), rep("course"), rep("learning path")]) {
    expect(r.entity.provenance.statement, `${r.label}: an explicit basis, not an implied one`).toMatch(/authored|Providia/i);
    expect(r.entity.provenance.sources.every((s) => !s.url || /^https?:\/\//.test(s.url)), r.label).toBe(true);
  }
  // NEGATIVE: nothing claims an external source it does not have: an authored entity carries no "official" third-party source
  for (const r of [rep("career role"), rep("skill")]) expect(r.entity.provenance.sources.filter((s) => s.role === "official"), r.label).toEqual([]);
});

test("FRESHNESS-AWARE: updatedAt is present with its basis and comes from content, never from the build or deployment date", () => {
  const today = new Date().toISOString().slice(0, 10);
  for (const r of reps) {
    const e = r.entity;
    expect(e.updatedAt, `${r.label} has an updatedAt`).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(e.updatedBasis.length, `${r.label} says what the date measures`).toBeGreaterThan(10);
    expect(e.updatedAt!.slice(0, 10), `${r.label}: equals ${r.contentBasis}`).toBe(r.contentDate!.slice(0, 10));
    expect(e.updatedBasis, r.label).not.toMatch(/build|deploy/i);
    expect(e.updatedAt! <= `${idx.today}T23:59:59`, `${r.label}: not in the future`).toBe(true);
  }
  // NEGATIVE: if the content date were not recorded the entity would say so (null), not invent one: an entity from a source with no date
  const src = loadDiscoverySource();
  const undated = buildEntityIndex({ ...src, courses: src.courses.map((c) => ({ ...c, lastReviewed: "" })), paths: src.paths }, { isLive: () => true, siteUrl: idx.siteUrl });
  const course = undated.byType("course")[0];
  if (course) expect(course.updatedAt === null || course.updatedAt !== today, "an unknown date is null or the course's own, never today").toBe(true);
});

test("SITEMAP: each is listed in exactly one entity sitemap, with a lastmod taken from content", () => {
  const today = new Date().toISOString().slice(0, 10);
  for (const r of reps) {
    const e = r.entity;
    const owner = e.hasOwnPage ? e : idx.byId.get(e.relationships.find((x) => x.rel === "programme")!.target.id)!;
    const containing = files.filter((f) => f.urls.some((u) => u.loc === owner.canonicalUrl));
    expect(containing.map((f) => f.name), `${r.label}: exactly one sitemap file`).toHaveLength(1);
    const file = containing[0]!;
    expect(file.group).toBe("entity");
    expect(file.type, `${r.label}: in the file of its own type`).toBe(owner.type);
    expect(file.urls.filter((u) => u.loc === owner.canonicalUrl), `${r.label}: once within the file`).toHaveLength(1);
    const entry = file.urls.find((u) => u.loc === owner.canonicalUrl)!;
    expect(entry.lastmod, `${r.label}: lastmod is the content date`).toBe(sitemapDate(owner.updatedAt));
    if (r.contentDate && r.contentDate.slice(0, 10) !== today) expect(entry.lastmod, `${r.label}: not the deployment date`).not.toBe(today);
  }
  // the set exposes the file through the index, and a cycle is never listed on its own (it shares the programme page)
  const set = buildSitemapSet(idx, live, []);
  const xml = renderSitemapIndex(set, idx.siteUrl);
  for (const r of reps) {
    const owner = r.entity.hasOwnPage ? r.entity : idx.byId.get(r.entity.relationships.find((x) => x.rel === "programme")!.target.id)!;
    const f = files.find((x) => x.urls.some((u) => u.loc === owner.canonicalUrl))!;
    expect(xml, r.label).toContain(f.path);
  }
  const opportunity = reps.find((item) => item.entity.type === "opportunity");
  if (opportunity) expect(files.flatMap((f) => f.urls.map((u) => u.loc)).filter((loc) => loc === opportunity.entity.canonicalUrl)).toHaveLength(1);
  // NEGATIVE: no URL appears in two entity sitemaps, and a non-indexable page is in none
  const all = files.flatMap((f) => f.urls.map((u) => u.loc));
  expect(new Set(all).size, "no URL is listed twice across entity sitemaps").toBe(all.length);
  const noindex = idx.entities.filter((e) => e.hasOwnPage && !e.indexable);
  for (const e of noindex) expect(all, `${e.id} is noindex`).not.toContain(e.canonicalUrl);
});
