import { expect, test } from "@playwright/test";
import { liveSwitch } from "../../src/lib/discovery/flags";
import { getEntityIndex } from "../../src/lib/discovery/source";
import { validateJsonLd } from "../../src/lib/discovery/jsonld";
import { getGraph, hrefFor } from "../../src/components/web/graph/load";
import { competencyMeta, competencyView, pathMeta, pathView, roleMeta, roleView, skillMeta, skillView, type PageMeta } from "../../src/components/web/graph/model";
import { entityJsonLd, graphMetadata } from "../../src/components/web/graph/seo";

const g = getGraph();
const all = getEntityIndex({ isLive: liveSwitch("all") });
// Only the types that existed before the graph pages: a graph page must then degrade links to them to plain text.
const none = getEntityIndex({ isLive: liveSwitch("programme,opportunity,change,guide") });

const metas: Array<{ id: string; meta: PageMeta }> = [
  ...[...g.roles.keys()].map((id) => ({ id: `career:${id}`, meta: roleMeta(roleView(g, id)!) })),
  ...[...g.skills.keys()].map((id) => ({ id: `skill:${id}`, meta: skillMeta(skillView(g, id)!) })),
  ...[...g.competencies.keys()].map((id) => ({ id: `competency:${id}`, meta: competencyMeta(competencyView(g, id)!) })),
  ...[...g.paths.keys()].map((id) => ({ id: `path:${id}`, meta: pathMeta(pathView(g, id)!) })),
];

test.describe("metadata generated from real data", () => {
  test("every page has a unique, non-empty title and a unique description of sensible length", () => {
    expect(metas.length).toBe(g.roles.size + g.skills.size + g.competencies.size + g.paths.size);
    const titles = new Map<string, string>();
    const descriptions = new Map<string, string>();
    for (const { id, meta } of metas) {
      expect(meta.title.trim().length, id).toBeGreaterThan(8);
      expect(meta.title.length, `${id} title too long`).toBeLessThanOrEqual(90);
      expect(meta.description.length, `${id} description`).toBeGreaterThanOrEqual(60);
      expect(meta.description.length, `${id} description too long`).toBeLessThanOrEqual(160);
      expect(`${meta.title}${meta.description}`, id).not.toMatch(/undefined|null|NaN|\[object/);
      expect(titles.has(meta.title), `duplicate title "${meta.title}": ${id} vs ${titles.get(meta.title)}`).toBe(false);
      expect(descriptions.has(meta.description), `duplicate description: ${id} vs ${descriptions.get(meta.description)}`).toBe(false);
      titles.set(meta.title, id);
      descriptions.set(meta.description, id);
    }
  });
  test("descriptions state only counts that the data supports", () => {
    const v = roleView(g, "ai-automation-specialist")!;
    const d = roleMeta(v).description;
    expect(d).toContain(`${v.rows.length} skills (${v.counts.core} core)`);
    expect(d).toMatch(/Not hiring or salary data\.$/);
    const s = skillView(g, "ai.ai-concepts")!;
    expect(skillMeta(s).description).toContain(`Needed by ${s.roles.length} role`);
  });
  test("a thin page is noindex; an ordinary page carries only the canonical, never a query string", () => {
    const meta = { title: "A title long enough", description: "d".repeat(80) };
    expect(graphMetadata(meta, "/skills/ai.x", "noindex").robots).toEqual({ index: false, follow: true });
    expect(graphMetadata(meta, "/skills/ai.x", "ok").robots).toBeUndefined();
    expect(graphMetadata(meta, "/skills/ai.x").alternates?.canonical).toBe("/skills/ai.x");
  });
});

test.describe("JSON-LD truthfulness", () => {
  const pageEntities = all.entities.filter((e) => ["career", "skill", "competency", "path"].includes(e.type));
  test("covers every entity type this workstream owns", () => {
    expect(new Set(pageEntities.map((e) => e.type))).toEqual(new Set(["career", "skill", "competency", "path"]));
  });
  test("every entity's markup validates, matches its canonical URL and claims nothing unsubstantiated", () => {
    for (const e of pageEntities) {
      const ld = entityJsonLd(e, all);
      expect(ld, e.id).not.toBeNull();
      expect(validateJsonLd(ld!, { url: e.canonicalUrl, siteUrl: all.siteUrl }), e.id).toEqual([]);
      const text = JSON.stringify(ld);
      expect(text, e.id).not.toMatch(/"(aggregateRating|review|offers|price|hasCredential|estimatedSalary|baseSalary|award|accreditedBy|educationalCredentialAwarded)":/);
    }
  });
  test("a role's Occupation skills are exactly its framework skills, no more", () => {
    for (const id of g.roles.keys()) {
      const e = all.byId.get(`career:${id}`)!;
      const ld = entityJsonLd(e, all) as { about: { skills?: string } };
      const real = [...g.roles.get(id)!.requirements].sort((a, b) => a.skill.localeCompare(b.skill)).map((q) => g.skills.get(q.skill)!.name).join(", ");
      expect(ld.about.skills ?? "", id).toBe(real);
    }
  });
  test("a path never carries an empty ItemList, and any list it has lists only published courses in step order", () => {
    for (const id of g.paths.keys()) {
      const e = all.byId.get(`path:${id}`)!;
      const ld = entityJsonLd(e, all) as { mainEntity?: { numberOfItems: number; itemListElement: Array<{ position: number; url: string }> } };
      if (!ld.mainEntity) continue;
      expect(ld.mainEntity.numberOfItems, id).toBeGreaterThan(0);
      const slugs = ld.mainEntity.itemListElement.map((x) => x.url.split("/learn/")[1]);
      for (const s of slugs) expect(g.authored.has(s), `${id} lists unpublished ${s}`).toBe(true);
      const positions = ld.mainEntity.itemListElement.map((x) => x.position);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    }
  });
  test("dates in markup are the recorded review date, never today's", () => {
    const e = all.byId.get("skill:ai.ai-concepts")!;
    expect(e.updatedAt).toBe(g.reviewedOn("ai"));
    const ld = entityJsonLd(all.byId.get("career:ai-automation-specialist")!, all) as { dateModified?: string };
    expect(ld.dateModified).toBe(g.reviewedOn("ai"));
  });
});

test.describe("link targets: a link on a graph page never leads to a 404", () => {
  test("with every type live, every entity a role, skill, competency or path page links to has a page", () => {
    const missing: string[] = [];
    const check = (type: Parameters<typeof hrefFor>[2], key: string, from: string) => { if (!hrefFor(all, g, type, key)) missing.push(`${from} -> ${type}:${key}`); };
    for (const id of g.roles.keys()) {
      const v = roleView(g, id)!;
      for (const r of v.rows) { check("skill", r.skill.id, id); for (const c of r.courses) check("course", c.course.slug, id); }
      for (const c of v.competencies) check("competency", c.id, id);
      for (const p of v.paths) check("path", p.id, id);
    }
    for (const id of g.skills.keys()) {
      const v = skillView(g, id)!;
      for (const s of [...v.prerequisites, ...v.dependents, ...v.related]) check("skill", s.id, id);
      for (const r of v.roles) check("career", r.roleId, id);
      for (const p of v.paths) check("path", p.id, id);
      if (v.competency) check("competency", v.competency.id, id);
    }
    for (const id of g.paths.keys()) {
      const v = pathView(g, id)!;
      for (const s of v.skillsGained) check("skill", s.id, id);
      for (const r of v.roles) check("career", r.id, id);
      for (const s of v.steps) if (s.status === "published") check("course", s.slug, id);
    }
    for (const id of g.competencies.keys()) for (const s of competencyView(g, id)!.skills) check("skill", s.id, id);
    expect(missing.slice(0, 10)).toEqual([]);
  });
  test("unpublished courses are never linked", () => {
    const planned = [...g.plan.keys()].find((s) => !g.authored.has(s))!;
    expect(hrefFor(all, g, "course", planned)).toBeNull();
    expect(hrefFor(all, g, "course", [...g.authored.keys()][0])).toBe(`/learn/${[...g.authored.keys()][0]}`);
  });
  test("when a type is not live, links to it degrade to plain text instead of a dead link", () => {
    expect(hrefFor(none, g, "skill", "ai.ai-concepts")).toBeNull();
    expect(hrefFor(none, g, "career", "ai-automation-specialist")).toBeNull();
    expect(hrefFor(all, g, "skill", "ai.no-such-skill")).toBeNull();
  });
});
