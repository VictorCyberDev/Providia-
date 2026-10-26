import { expect, test } from "@playwright/test";
import { LEVELS, levelRank } from "../../src/domain/career/types";
import { KIND_LEVEL } from "../../src/domain/career/evidence";
import { liveSwitch } from "../../src/lib/discovery/flags";
import { buildEntityIndex } from "../../src/lib/discovery/entities";
import { opp, testSource } from "../../src/lib/discovery/testing";
import { getEntityIndex } from "../../src/lib/discovery/source";
import { loadGraphInput } from "../../src/components/web/graph/load";
import {
  THIN_PAGE_MIN, breadcrumbJsonLd, buildGraph, clip, competencyView, evidenceLevelInfo, highestEstablishable, paginate, parsePage, pathView, relatedOpportunities,
  roleView, skillView, verdictFor, type GraphInput,
} from "../../src/components/web/graph/model";

const real = buildGraph(loadGraphInput());

const fixtureInput = (): GraphInput => ({
  frameworks: [{
    info: { vertical: "ai", version: "1.0.0", basis: "Authored by Providia.", reviewedOn: "2026-10-01" },
    competencies: [{ id: "c1", name: "Retrieval", summary: "Grounding." }, { id: "c2", name: "Evaluation", summary: "Measuring." }],
    skills: [
      { id: "ai.a", name: "Skill A", summary: "Skill A does a thing that matters for roles.", competency: "c1", prerequisites: [], related: ["ai.b"] },
      { id: "ai.b", name: "Skill B", summary: "Skill B builds on A with more depth for roles.", competency: "c1", prerequisites: ["ai.a"], related: [] },
      { id: "ai.c", name: "Skill C", summary: "Skill C is an isolated skill nothing refers to.", competency: "c2", prerequisites: [], related: [] },
      { id: "ai.d", name: "Skill D", summary: "Skill D has exactly one relationship with others.", competency: "c2", prerequisites: ["ai.a"], related: [] },
    ],
    roles: [{ id: "r1", name: "Role One", family: "Engineering", summary: "Builds things.", requirements: [
      { skill: "ai.a", importance: "core", target: "demonstrated", why: "Needed to build anything at all." },
      { skill: "ai.b", importance: "important", target: "assessed", why: "Needed to build the deeper parts." },
      { skill: "ai.d", importance: "supporting", target: "practised", why: "Occasionally needed for support work." },
    ] }],
  }],
  courses: [
    { slug: "course-a", title: "Course A", summary: "Teaches A.", school: "ai", cluster: "x", level: "beginner", estimatedHours: 5, lessonCount: 8, skills: [{ skill: "ai.a", upTo: "assessed" }], roles: ["r1"], prerequisites: [], lastReviewed: "2026-10-02" },
  ],
  plan: [
    { slug: "course-a", title: "Course A", school: "ai", cluster: "x", level: "beginner", estimatedHours: 5, skills: [{ skill: "ai.a", upTo: "assessed" }], roles: ["r1"], prerequisites: [] },
    { slug: "course-b", title: "Course B", school: "ai", cluster: "x", level: "intermediate", estimatedHours: 7, skills: [{ skill: "ai.b", upTo: "demonstrated" }], roles: ["r1"], prerequisites: ["course-a", "course-z"] },
    { slug: "course-z", title: "Course Z", school: "ai", cluster: "x", level: null, estimatedHours: null, skills: [], roles: [], prerequisites: [] },
  ],
  paths: [{ id: "p1", title: "Path One", summary: "x".repeat(110), school: "ai", roles: ["r1"], steps: [{ course: "course-a" }, { course: "course-b", milestone: "Ship the thing end to end" }, { course: "course-z", optional: true }], skillsGained: ["ai.a", "ai.b", "ai.d"], proofGenerated: ["A working demo shown to a reviewer"] }],
  tasks: [{ kind: "project", id: "proj-1", title: "Project One", summary: "Do it.", skills: ["ai.a"], effort: "about 4 hours" }],
});

test.describe("relationship integrity across the real framework, courses, plan, paths and tasks", () => {
  const input = real.input;
  test("every role requirement, prerequisite and related skill resolves", () => {
    for (const r of real.roles.values()) for (const q of r.requirements) expect(real.skills.has(q.skill), `${r.id} -> ${q.skill}`).toBe(true);
    for (const s of real.skills.values()) {
      expect(real.competencies.has(s.competency), `${s.id} competency`).toBe(true);
      for (const p of [...s.prerequisites, ...s.related]) expect(real.skills.has(p), `${s.id} -> ${p}`).toBe(true);
    }
  });
  test("every authored course points at existing skills and roles and is in the plan", () => {
    expect(input.courses.length).toBeGreaterThan(0);
    for (const c of input.courses) {
      expect(real.plan.has(c.slug), `${c.slug} missing from matrix`).toBe(true);
      for (const s of c.skills) expect(real.skills.has(s.skill), `${c.slug} -> ${s.skill}`).toBe(true);
      for (const r of c.roles) expect(real.roles.has(r), `${c.slug} -> role ${r}`).toBe(true);
    }
  });
  test("every learning path step is a course in the plan or an authored course; every path skill and role exists", () => {
    expect(real.paths.size).toBeGreaterThan(0);
    for (const p of real.paths.values()) {
      for (const s of p.steps) expect(real.plan.has(s.course) || real.authored.has(s.course), `${p.id} -> course ${s.course}`).toBe(true);
      for (const s of p.skillsGained) expect(real.skills.has(s), `${p.id} -> skill ${s}`).toBe(true);
      for (const r of p.roles) expect(real.roles.has(r), `${p.id} -> role ${r}`).toBe(true);
    }
  });
  test("every mastery task covers only skills that exist", () => {
    for (const t of input.tasks) for (const s of t.skills) expect(real.skills.has(s), `${t.id} -> ${s}`).toBe(true);
  });
  test("every view builds, with no unresolved reference left behind", () => {
    for (const id of real.roles.keys()) {
      const v = roleView(real, id)!;
      expect(v.rows.length, id).toBe(real.roles.get(id)!.requirements.length);
      for (const row of v.rows) for (const c of row.courses) expect(real.authored.has(c.course.slug)).toBe(true);
    }
    for (const id of real.skills.keys()) expect(skillView(real, id)).not.toBeNull();
    for (const id of real.competencies.keys()) expect(competencyView(real, id)!.skills.length, id).toBeGreaterThan(0);
    for (const id of real.paths.keys()) {
      const v = pathView(real, id)!;
      expect(v.steps.length).toBe(real.paths.get(id)!.steps.length);
      expect(v.steps.every((s) => ["published", "planned", "unlisted"].includes(s.status))).toBe(true);
    }
  });
  test("a skill is only said to be taught by AUTHORED courses; planned ones are kept apart", () => {
    for (const [skill, list] of real.coursesBySkill) for (const c of list) expect(real.authored.has(c.course.slug), skill).toBe(true);
    for (const [, list] of real.plannedBySkill) for (const p of list) expect(real.authored.has(p.slug)).toBe(false);
  });
});

test.describe("thin-page rule", () => {
  test("thresholds are defined and verdicts follow them", () => {
    expect(THIN_PAGE_MIN).toEqual({ career: 3, skill: 3, competency: 2, path: 3 });
    expect(verdictFor("skill", 0)).toBe("missing");
    expect(verdictFor("skill", 1)).toBe("noindex");
    expect(verdictFor("skill", 2)).toBe("noindex");
    expect(verdictFor("skill", 3)).toBe("ok");
    expect(verdictFor("competency", 1)).toBe("noindex");
    expect(verdictFor("competency", 2)).toBe("ok");
    expect(verdictFor("career", 2)).toBe("noindex");
  });
  test("a skill nothing refers to is missing; one thin link is noindex; a connected skill is ok", () => {
    const g = buildGraph(fixtureInput());
    expect(skillView(g, "ai.c")!.relationships).toBe(0);
    expect(skillView(g, "ai.c")!.verdict).toBe("missing");
    const d = skillView(g, "ai.d")!; // prerequisite a + role r1 + path p1 = 3
    expect(d.relationships).toBe(3);
    const a = skillView(g, "ai.a")!;
    expect(a.verdict).toBe("ok");
    expect(skillView(g, "ai.nope")).toBeNull();
  });
  test("a competency with one skill is noindex, with two is ok", () => {
    const input = fixtureInput();
    input.frameworks[0].competencies.push({ id: "c3", name: "Lonely", summary: "One skill only." });
    input.frameworks[0].skills.push({ id: "ai.e", name: "Skill E", summary: "Skill E is the only skill in its competency.", competency: "c3", prerequisites: [], related: [] });
    const g = buildGraph(input);
    expect(competencyView(g, "c1")!.verdict).toBe("ok");
    expect(competencyView(g, "c2")!.verdict).toBe("ok");
    expect(competencyView(g, "c3")!.verdict).toBe("noindex");
  });
  test("in the real data, every role and path clears the threshold and the skills verdicts are reported", () => {
    for (const id of real.roles.keys()) expect(roleView(real, id)!.verdict, id).toBe("ok");
    for (const id of real.paths.keys()) expect(pathView(real, id)!.verdict, id).toBe("ok");
    const verdicts = [...real.skills.keys()].map((id) => skillView(real, id)!.verdict);
    const missing = verdicts.filter((v) => v === "missing").length;
    const noindex = verdicts.filter((v) => v === "noindex").length;
    console.log(`skills: ${verdicts.length - missing - noindex} ok, ${noindex} noindex, ${missing} missing`);
    expect(verdicts.length).toBe(real.skills.size);
    expect(verdicts.filter((v) => v === "ok").length).toBeGreaterThan(0);
  });
});

test.describe("views", () => {
  const g = buildGraph(fixtureInput());
  test("requirement rows say whether a course reaches the target; unpublished courses are not counted as teaching", () => {
    const v = roleView(g, "r1")!;
    const a = v.rows.find((r) => r.skill.id === "ai.a")!;
    expect(a.courses).toHaveLength(1);
    expect(a.courses[0].reachesTarget).toBe(false); // assessed < demonstrated
    const b = v.rows.find((r) => r.skill.id === "ai.b")!;
    expect(b.courses).toHaveLength(0);
    expect(b.planned.map((p) => p.slug)).toEqual(["course-b"]);
    expect(v.plannedOnly.map((p) => p.slug)).toEqual(["course-b"]);
    expect(v.rows.map((r) => r.requirement.importance)).toEqual(["core", "important", "supporting"]);
    expect(v.tasks.map((t) => t.id)).toEqual(["proj-1"]);
  });
  test("path hours are summed from real and planned numbers; unknown stays unknown", () => {
    const v = pathView(g, "p1")!;
    expect(v.steps.map((s) => s.status)).toEqual(["published", "planned", "planned"]);
    expect(v.hours.core).toBe(12); // 5 + 7, the optional step is excluded
    expect(v.hours.withOptional).toBe(12);
    expect(v.hours.unknownSteps).toBe(1);
    expect(v.steps[2].hours).toBeNull();
    expect(v.steps[1].hoursBasis).toBe("plan");
    expect(v.steps[0].hoursBasis).toBe("course");
    expect(v.outsidePrerequisites).toEqual([]); // course-a and course-z are both steps of this path
  });
  test("prerequisites outside the path are reported with their publication status", () => {
    const input = fixtureInput();
    input.paths[0].steps = [{ course: "course-b" }, { course: "course-b-2" }, { course: "course-b-3" }];
    input.plan.push({ slug: "course-b-2", title: "B2", school: "ai", cluster: "x", level: null, estimatedHours: 2, skills: [], roles: [], prerequisites: [] }, { slug: "course-b-3", title: "B3", school: "ai", cluster: "x", level: null, estimatedHours: 2, skills: [], roles: [], prerequisites: [] });
    const v = pathView(buildGraph(input), "p1")!;
    expect(v.outsidePrerequisites).toEqual([{ slug: "course-a", title: "Course A", published: true }, { slug: "course-z", title: "Course Z", published: false }]);
    expect(v.steps[0].level).toBe("intermediate");
    expect(v.steps[2].status).toBe("planned");
  });
  test("highestEstablishable never exceeds what the content declares", () => {
    expect(highestEstablishable([], [])).toBeNull();
    expect(highestEstablishable([{ upTo: "learning" }], [])).toBe("learning");
    expect(highestEstablishable([{ upTo: "learning" }], [{ kind: "assessment", id: "a", title: "t", summary: null, skills: [], effort: null }])).toBe("assessed");
    expect(highestEstablishable([{ upTo: "assessed" }], [{ kind: "simulation", id: "a", title: "t", summary: null, skills: [], effort: null }])).toBe("demonstrated");
    expect(skillView(g, "ai.a")!.establishable).toBe("demonstrated"); // via the project
    expect(skillView(g, "ai.b")!.establishable).toBeNull();
  });
  test("dependents are the inverse of prerequisites", () => {
    expect(skillView(g, "ai.a")!.dependents.map((s) => s.id).sort()).toEqual(["ai.b", "ai.d"]);
    for (const [id, s] of real.skills) for (const p of s.prerequisites) expect(skillView(real, p)!.dependents.map((x) => x.id)).toContain(id);
  });
});

test.describe("evidence level explanation", () => {
  const info = evidenceLevelInfo();
  test("covers every level in order, and is derived from the evidence rules", () => {
    expect(info.map((i) => i.level)).toEqual([...LEVELS]);
    for (const i of info) {
      expect(i.meaning.length).toBeGreaterThan(30);
      const kinds = Object.entries(KIND_LEVEL).filter(([, l]) => l === i.level);
      expect(i.established.length, i.level).toBe(kinds.length);
    }
    expect(levelRank("validated")).toBeGreaterThan(levelRank("demonstrated"));
  });
  test("a learner's own claim is never presented as verified, and only unverifiable levels say so", () => {
    const exposed = info.find((i) => i.level === "exposed")!;
    expect(exposed.vouchedBy).toEqual(["the learner"]);
    expect(exposed.meaning).toMatch(/never counts/i);
    expect(info.find((i) => i.level === "unknown")!.established).toEqual([]);
    expect(info.find((i) => i.level === "demonstrated")!.vouchedBy.join(" ")).toMatch(/rubric|reviewer/);
  });
});

test.describe("related opportunities are honest, by field only", () => {
  const field = (id: string, fields: string[], extra = {}) => opp({ id, fields: fields as never, deadline: "2026-11-15", ...extra, domain: { providerId: "p", providerSlug: "prov", programmeId: `prog-${id}`, programmeSlug: id, cycleId: id, cycleKey: "2026", kind: "scholarship", legacySlug: id } });
  const index = buildEntityIndex(testSource({ opportunities: [field("cs-grant", ["computing"]), field("law-prize", ["law"]), field("old-cs", ["computing"], { deadline: "2026-01-01" }), field("scam-cs", ["computing"], { trust: "warning", scamSignals: ["asks-payment"] }), field("biz", ["business"], { deadline: "2026-11-01" })] }), { isLive: liveSwitch("all"), siteUrl: "https://providia.test" });
  test("matches only the school's adjacent fields, open listings, never scam-flagged ones", () => {
    expect(relatedOpportunities(index, "ai").map((o) => o.href)).toEqual(["/opportunities/cs-grant"]);
    expect(relatedOpportunities(index, "sw").map((o) => o.href)).toEqual(["/opportunities/cs-grant"]);
    expect(relatedOpportunities(index, "lead").map((o) => o.href)).toEqual(["/opportunities/biz"]);
  });
  test("a school with no adjacent field gets none, and a non-live programme type gives none", () => {
    expect(relatedOpportunities(index, "career")).toEqual([]);
    const noProgrammes = buildEntityIndex(testSource(), { isLive: liveSwitch("opportunity"), siteUrl: "https://providia.test" });
    expect(relatedOpportunities(noProgrammes, "ai")).toEqual([]);
  });
});

test.describe("pagination and text helpers", () => {
  test("paginate clamps instead of returning empty pages", () => {
    const items = Array.from({ length: 25 }, (_, i) => i);
    expect(paginate(items, 1, 12)).toMatchObject({ page: 1, pages: 3, from: 1, to: 12, total: 25 });
    expect(paginate(items, 3, 12).items).toHaveLength(1);
    expect(paginate(items, 99, 12).page).toBe(3);
    expect(paginate(items, -4, 12).page).toBe(1);
    expect(paginate([], 1, 12)).toMatchObject({ page: 1, pages: 1, total: 0, from: 0, to: 0 });
  });
  test("page numbers from the query string are sanitised", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("2")).toBe(2);
    expect(parsePage(["3", "9"])).toBe(3);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("-5")).toBe(1);
    expect(parsePage("99999999")).toBe(1);
  });
  test("clip cuts at a word boundary and keeps short text intact", () => {
    expect(clip("short text")).toBe("short text");
    const long = clip("word ".repeat(80), 100);
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith("…")).toBe(true);
    expect(long).not.toMatch(/wor…$/);
  });
  test("breadcrumb JSON-LD has sequential positions and absolute URLs", () => {
    const ld = breadcrumbJsonLd([{ name: "Skills", path: "/skills" }, { name: "A", path: "/skills/ai.a" }], "https://providia.test");
    expect(ld["@type"]).toBe("BreadcrumbList");
    expect(ld.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(ld.itemListElement[1].item).toBe("https://providia.test/skills/ai.a");
  });
});

test.describe("entity index agreement with the discovery contract", () => {
  const index = getEntityIndex({ isLive: liveSwitch("all") });
  test("every framework role, skill, competency and path is a discovery entity at the canonical path", () => {
    for (const id of real.roles.keys()) expect(index.byId.get(`career:${id}`)?.canonicalPath).toBe(`/careers/${id}`);
    for (const id of real.skills.keys()) expect(index.byId.get(`skill:${id}`)?.canonicalPath).toBe(`/skills/${id}`);
    for (const id of real.competencies.keys()) expect(index.byId.get(`competency:${id}`)?.canonicalPath).toBe(`/skills/competencies/${id}`);
    for (const id of real.paths.keys()) expect(index.byId.get(`path:${id}`)?.canonicalPath).toBe(`/learn/paths/${id}`);
  });
  test("when the types are not live, the index has none of them (so the pages answer notFound)", () => {
    // The default is now every built type; "off" is the set that existed before the graph pages.
    const off = getEntityIndex({ isLive: liveSwitch("programme,opportunity,change,guide") });
    for (const t of ["career", "skill", "competency", "path"] as const) expect(off.byType(t)).toHaveLength(0);
  });
});
