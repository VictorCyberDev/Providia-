import { expect, test } from "@playwright/test";
import { buildEntityIndex, liveSwitch, parseEntityId, parseLiveEntities, canonicalPathFor, slugify, DEFAULT_LIVE } from "../../src/lib/discovery/entities";
import { BUILT_PAGE_TYPES, everyTypeLive } from "../../src/lib/discovery/flags";
import { relatedLinks } from "../../src/lib/discovery/related-links";
import { opp, testSource, TEST_TODAY } from "../../src/lib/discovery/testing";
import { loadDiscoverySource } from "../../src/lib/discovery/source";

const SITE = "https://providia.test";
const all = everyTypeLive;
const build = (isLive = all, overrides = {}) => buildEntityIndex(testSource(overrides), { isLive, siteUrl: SITE });

test.describe("discovery flags and URL scheme", () => {
  test("default live set is every entity type whose page is built, and never a type without a page", () => {
    expect([...parseLiveEntities(undefined).live].sort()).toEqual([...DEFAULT_LIVE].sort());
    expect([...DEFAULT_LIVE].sort()).toEqual([...BUILT_PAGE_TYPES].sort());
    for (const t of ["course", "lesson", "path", "career", "skill", "competency", "newsroom", "edition", "hub", "programme", "guide"] as const) expect(parseLiveEntities("").live.has(t), t).toBe(true);
    expect(parseLiveEntities("").live.has("provider")).toBe(true); // /providers/<slug> is built
  });
  test("all, explicit, additive and subtractive forms; unknown tokens are reported, not guessed", () => {
    expect(parseLiveEntities("all").live.size).toBe(BUILT_PAGE_TYPES.length);
    expect([...parseLiveEntities("course,path").live].sort()).toEqual(["course", "path"]);
    expect(parseLiveEntities("+course").live.has("programme")).toBe(true);
    expect(parseLiveEntities("+course").live.has("course")).toBe(true);
    expect(parseLiveEntities("-guide").live.has("guide")).toBe(false);
    expect(parseLiveEntities("-guide").live.has("programme")).toBe(true);
    expect(parseLiveEntities("course, banana").unknown).toEqual(["banana"]);
    // the environment can narrow the set but can never switch on a type that has no page
    const narrowed = parseLiveEntities("provider");
    expect([...narrowed.live]).toEqual(["provider"]); // the environment can narrow the set to built types only
    expect(parseLiveEntities("+provider,+course").unbuilt).toEqual([]);
    expect(liveSwitch("all")({ type: "provider" })).toBe(true);
  });
  test("canonical paths follow the documented scheme and skill ids are verbatim", () => {
    expect(canonicalPathFor("course", "rag-basics")).toBe("/learn/rag-basics");
    expect(canonicalPathFor("path", "x")).toBe("/learn/paths/x");
    expect(canonicalPathFor("career", "ai-engineer")).toBe("/careers/ai-engineer");
    expect(canonicalPathFor("skill", "ai.rag-pipelines")).toBe("/skills/ai.rag-pipelines");
    expect(canonicalPathFor("provider", "acme")).toBe("/providers/acme");
    expect(canonicalPathFor("programme", "alpha")).toBe("/opportunities/alpha");
    expect(canonicalPathFor("opportunity", "alpha-2026", "alpha")).toBe("/opportunities/alpha");
    expect(() => canonicalPathFor("change", "x")).toThrow();
  });
  test("entity ids parse and reject path tricks", () => {
    expect(parseEntityId("skill:ai.rag-pipelines")).toEqual({ type: "skill", key: "ai.rag-pipelines" });
    expect(parseEntityId("skill:../etc")).toBeNull();
    expect(parseEntityId("nocolon")).toBeNull();
    expect(slugify("Gates & Co. (Africa)")).toBe("gates-and-co-africa");
  });
});

test.describe("canonical entity index", () => {
  test("every entity has a stable id, canonical URL, title, summary, provenance and an honest updatedAt", () => {
    const idx = build();
    expect(idx.entities.length).toBeGreaterThan(10);
    for (const e of idx.entities) {
      expect(e.id).toBe(`${e.type}:${e.key}`);
      expect(e.canonicalUrl).toBe(`${SITE}${e.canonicalPath}`);
      expect(e.title.trim()).not.toBe("");
      expect(e.summary.trim()).not.toBe("");
      expect(e.provenance.statement.trim()).not.toBe("");
      expect(e.updatedBasis.trim()).not.toBe("");
      // never the evaluation date unless a source recorded it
      if (e.updatedAt) expect(e.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
    expect(new Set(idx.entities.map((e) => e.id)).size).toBe(idx.entities.length);
  });

  test("updatedAt is the recorded date and unknown stays unknown", () => {
    const idx = build();
    expect(idx.byId.get("programme:alpha")!.updatedAt).toBe("2026-10-18");
    expect(idx.byId.get("path:ai-engineer-path")!.updatedAt).toBe("2026-09-25"); // latest review among its published courses
    expect(idx.entities.filter((e) => e.updatedAt === TEST_TODAY)).toHaveLength(0);
  });

  test("scam-warning listings never appear on any machine surface", () => {
    const idx = build();
    expect(idx.entities.some((e) => e.key.includes("scam") || e.title.includes("scam") || e.title.includes("Scam"))).toBe(false);
    expect(idx.entities.some((e) => e.canonicalPath.includes("scam"))).toBe(false);
    const providers = idx.byType("provider").map((p) => p.title);
    expect(providers).not.toContain("Scam Org");
  });

  test("programme is evergreen: one entity per programme, cycles canonicalise to it and have no page of their own", () => {
    const idx = build();
    const programme = idx.byId.get("programme:alpha")!;
    expect(programme.hasOwnPage).toBe(true);
    expect(programme.attributes.cycleCount).toBe(2);
    const cycle = idx.byId.get("opportunity:alpha-2025")!;
    expect(cycle.hasOwnPage).toBe(false);
    expect(cycle.canonicalUrl).toBe(programme.canonicalUrl);
    expect(programme.relationships.filter((r) => r.rel === "cycle").map((r) => r.target.id).sort()).toEqual(["opportunity:alpha-2025", "opportunity:alpha-2026"]);
    expect(programme.relationships.find((r) => r.rel === "currentCycle")!.target.id).toBe("opportunity:alpha-2026");
    // the page-owning set has no duplicate URLs
    const urls = idx.entities.filter((e) => e.hasOwnPage).map((e) => e.canonicalUrl);
    expect(new Set(urls).size).toBe(urls.length);
  });

  test("a recorded 'changed' re-check becomes a public change record with its source and date", () => {
    const idx = build();
    const change = idx.byType("change");
    expect(change).toHaveLength(1);
    expect(change[0].updatedAt).toBe("2026-10-19");
    expect(change[0].summary).toBe("The deadline moved.");
    expect(change[0].hasOwnPage).toBe(false);
    expect(change[0].provenance.sources[0]).toMatchObject({ url: "https://example.org/beta-2026", checkedAt: "2026-10-19" });
    expect(change[0].relationships.map((r) => r.rel).sort()).toEqual(["cycle", "subject"]);
  });

  test("provenance names the official source and carries only status and date of each check", () => {
    const beta = build().byId.get("opportunity:beta-2026")!;
    expect(beta.provenance.sources[0]).toMatchObject({ role: "official", url: "https://example.org/beta-2026" });
    expect(beta.provenance.verification!.find((v) => v.field === "deadline")).toEqual({ field: "deadline", status: "changed", checkedAt: "2026-10-19", method: "recheck" });
    expect(JSON.stringify(beta.provenance)).not.toContain("The deadline moved.");
    expect(beta.attributes.country).toBe("NG");
    const unknownCountry = buildEntityIndex(testSource({ opportunities: [opp({ id: "online-1", country: "XX" })] }), { isLive: all, siteUrl: SITE });
    expect(unknownCountry.byId.get("opportunity:online-1")!.attributes.country).toBeNull();
  });

  test("career graph relationships: roles, skills, competencies, courses and paths link both ways", () => {
    const idx = build();
    const rel = (id: string, r: string) => idx.byId.get(id)!.relationships.filter((x) => x.rel === r).map((x) => x.target.id).sort();
    expect(rel("career:ai-engineer", "requiresSkill")).toEqual(["skill:ai.rag-pipelines"]);
    expect(idx.byId.get("career:ai-engineer")!.relationships.find((r) => r.rel === "requiresSkill")!.attributes).toEqual({ importance: "core", target: "practised" });
    expect(rel("career:ai-engineer", "coursesFor")).toEqual(["course:rag-advanced", "course:rag-basics"]);
    expect(rel("career:ai-engineer", "pathsFor")).toEqual(["path:ai-engineer-path"]);
    expect(rel("skill:ai.rag-pipelines", "competency")).toEqual(["competency:ai.retrieval"]);
    expect(rel("skill:ai.rag-pipelines", "taughtBy")).toEqual(["course:rag-advanced", "course:rag-basics"]);
    expect(rel("skill:ai.rag-pipelines", "neededBy")).toEqual(["career:ai-engineer"]);
    expect(rel("skill:ai.rag-pipelines", "prerequisite")).toEqual(["skill:ai.embeddings"]);
    expect(rel("course:rag-advanced", "prerequisite")).toEqual(["course:rag-basics"]);
    expect(rel("course:rag-basics", "partOfPath")).toEqual(["path:ai-engineer-path"]);
    expect(idx.byId.get("path:ai-engineer-path")!.relationships.filter((r) => r.rel === "step").map((r) => r.attributes)).toEqual([{ position: 1, optional: false }, { position: 2, optional: true }]);
  });

  test("relationships never dangle: every target exists, and non-live types are dropped with their links", () => {
    const idx = build(liveSwitch("programme,opportunity,course,skill"));
    for (const e of idx.entities) for (const r of e.relationships) expect(idx.byId.has(r.target.id)).toBe(true);
    expect(idx.byType("career")).toHaveLength(0);
    expect(idx.byType("provider")).toHaveLength(0); // not in this live set
    expect(idx.byId.get("course:rag-basics")!.relationships.some((r) => r.target.type === "career" || r.target.type === "path")).toBe(false);
    expect(idx.byId.get("programme:alpha")!.relationships.some((r) => r.rel === "provider")).toBe(false);
  });

  test("default flags expose every built type, providers included", () => {
    const idx = buildEntityIndex(testSource(), { isLive: liveSwitch(undefined), siteUrl: SITE });
    const types = new Set(idx.entities.map((e) => e.type));
    for (const t of ["course", "path", "career", "skill", "competency", "programme"] as const) expect(types.has(t), t).toBe(true);
    expect(types.has("provider")).toBe(true);
    expect(idx.byId.get("programme:alpha")!.relationships.some((r) => r.rel === "provider")).toBe(true);
  });

  test("a malformed key cannot become a URL", () => {
    const idx = buildEntityIndex(testSource({ guides: [{ slug: "../x", title: "t", description: "d", updated: "2026-01-01", readMinutes: 1, topics: [], sections: [], faqs: [] }] }), { isLive: all, siteUrl: SITE });
    expect(idx.byType("guide")).toHaveLength(0);
  });

  test("output order is deterministic", () => {
    const a = build().entities.map((e) => e.id);
    const reversed = testSource();
    reversed.opportunities.reverse();
    reversed.courses.reverse();
    expect(buildEntityIndex(reversed, { isLive: all, siteUrl: SITE }).entities.map((e) => e.id)).toEqual(a);
  });

  test("no entity claims accreditation, ratings, outcomes or credentials", () => {
    const text = JSON.stringify(build().entities).toLowerCase();
    for (const banned of ["accredited by", "rating", "guaranteed", "you will get a job", "certified by", "salary"]) expect(text).not.toContain(banned);
  });
});

test.describe("semantic internal links", () => {
  test("groups come from relationships, skip pageless targets and self links, and are capped", () => {
    const idx = build();
    const groups = relatedLinks(idx.byId.get("programme:alpha")!, SITE);
    expect(groups.map((g) => g.rel)).toEqual(["provider"]);
    expect(groups[0].links[0].href).toBe("/providers/test-foundation");
    const career = relatedLinks(idx.byId.get("career:ai-engineer")!, SITE).map((g) => g.rel);
    expect(career).toEqual(expect.arrayContaining(["requiresSkill", "coursesFor", "pathsFor"]));
  });
});

test.describe("real catalogue", () => {
  test("the shipped catalogue builds a consistent index under default and full flags", () => {
    const source = loadDiscoverySource("2026-10-25");
    for (const isLive of [liveSwitch(undefined), liveSwitch("programme,guide"), all]) {
      const idx = buildEntityIndex(source, { isLive, siteUrl: SITE });
      expect(idx.byType("programme")).toHaveLength(0);
      expect(idx.byType("opportunity")).toHaveLength(0);
      expect(idx.byType("provider").every((provider) => !provider.indexable)).toBe(true);
      expect(new Set(idx.entities.map((e) => e.id)).size).toBe(idx.entities.length);
      for (const e of idx.entities) for (const r of e.relationships) expect(idx.byId.has(r.target.id)).toBe(true);
      const urls = idx.entities.filter((e) => e.hasOwnPage).map((e) => e.canonicalUrl);
      expect(new Set(urls).size).toBe(urls.length);
      expect(idx.entities.every((e) => e.provenance.statement && e.canonicalUrl.startsWith(SITE))).toBe(true);
    }
  });
});
