import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { OPPORTUNITY_DISCLAIMER } from "../../src/lib/career/copy";
import { matchRelated, relatedOpportunities, relationFor, RELATED_BASIS } from "../../src/lib/career/opportunity-link";
import { careerRegistry } from "../../src/lib/career/framework";
import { OPPS } from "./career-app-fixture";

const ai = { id: "ai-automation-specialist", family: "Automation", vertical: "ai" };
const TODAY = "2026-10-25";

test.describe("opportunity link honesty", () => {
  test("matches by field only and says so; every item names what matched", () => {
    const r = matchRelated(ai, OPPS, TODAY);
    expect(r.basis).toBe("Related by field");
    expect(r.items.map((i) => i.slug)).toEqual(["open-computing"]);
    expect(r.items[0]!.matchedOn).toEqual(["field: computing"]);
    expect(r.items[0]!.basis).toBe(RELATED_BASIS);
    expect(r.note).toBe(OPPORTUNITY_DISCLAIMER);
    expect(r.note).toMatch(/Nothing here says you are eligible/);
  });
  test("results carry no eligibility, fit, score or percentage fields", () => {
    const item = matchRelated(ai, OPPS, TODAY).items[0]!;
    const keys = Object.keys(item).join(",");
    expect(keys).not.toMatch(/eligib|fit|score|match(?!edOn)|percent|probab|rank/i);
  });
  test("expired deadlines and scam-flagged listings are never returned", () => {
    const slugs = matchRelated(ai, OPPS, TODAY).items.map((i) => i.slug);
    expect(slugs).not.toContain("closed-computing");
    expect(slugs).not.toContain("scam-computing");
    expect(matchRelated(ai, OPPS, "2026-09-01").items.map((i) => i.slug).sort()).toEqual(["closed-computing", "open-computing"]);
  });
  test("a deadline of today is still open; a malformed deadline is dropped, never guessed", () => {
    const list = [{ ...OPPS[0]!, slug: "today", deadline: TODAY }, { ...OPPS[0]!, slug: "bad", deadline: "rolling" }];
    expect(matchRelated(ai, list, TODAY).items.map((i) => i.slug)).toEqual(["today"]);
  });
  test("the catch-all field 'any' never counts as a match", () => {
    expect(matchRelated(ai, [{ ...OPPS[0]!, slug: "x", fields: ["any"] }], TODAY).items).toEqual([]);
    expect(matchRelated({ id: "team-lead", family: "People leadership", vertical: "lead" }, OPPS, TODAY).items.map((i) => i.slug)).toEqual(["open-business"]);
  });
  test("career-vertical roles relate by opportunity type; roles with no honest link return nothing with the reason", () => {
    const sch = matchRelated({ id: "scholarship-applicant", family: "Scholarships", vertical: "career" }, OPPS, TODAY);
    // a type match is a real match even when the listing's field is the catch-all "any"; the flagged and closed ones stay out
    expect(sch.items.map((i) => i.slug)).toEqual(["open-scholarship", "any-only"]);
    expect(sch.items[0]!.matchedOn).toEqual(["type: scholarship"]);
    const free = matchRelated({ id: "independent-freelancer", family: "Independent work", vertical: "career" }, OPPS, TODAY);
    expect(free.items).toEqual([]);
    expect(free.emptyReason).toMatch(/relates honestly/);
  });
  test("an empty result says why; the limit applies after counting", () => {
    expect(matchRelated(ai, [], TODAY).emptyReason).toMatch(/No open listing/);
    const many = Array.from({ length: 9 }, (_, i) => ({ ...OPPS[0]!, slug: `o${i}`, deadline: `2026-12-0${i + 1}` }));
    const r = matchRelated(ai, many, TODAY, 3);
    expect(r.items).toHaveLength(3);
    expect(r.total).toBe(9);
    expect(r.items.map((i) => i.deadline)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
  });
  test("results are sorted by deadline then slug, and link to the in-app opportunity page", () => {
    const r = matchRelated(ai, [{ ...OPPS[0]!, slug: "b", deadline: "2026-12-02" }, { ...OPPS[0]!, slug: "a", deadline: "2026-12-02" }, { ...OPPS[0]!, slug: "c", deadline: "2026-11-30" }], TODAY);
    expect(r.items.map((i) => i.slug)).toEqual(["c", "a", "b"]);
    expect(r.items[0]!.href).toBe("/app/s/c");
  });
  test("every role in the framework has a defined relation (possibly none), and the live catalogue never yields a flagged or closed listing", () => {
    for (const r of careerRegistry().roles.values()) {
      const rel = relationFor({ id: r.id, family: r.family, vertical: r.vertical });
      expect(Array.isArray(rel.fields) && Array.isArray(rel.types)).toBe(true);
    }
    const live = relatedOpportunities(ai, { today: "2026-01-01", limit: 500 });
    expect(live.basis).toBe("Related by field");
    const bySlug = new Map(OPPORTUNITIES.map((o) => [o.slug, o]));
    for (const i of live.items) {
      const o = bySlug.get(i.slug)!;
      expect(o.trust).not.toBe("warning");
      expect(o.deadline >= "2026-01-01").toBe(true);
      expect(o.fields).toContain("computing");
    }
  });
});
