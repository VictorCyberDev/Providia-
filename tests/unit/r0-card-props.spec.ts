import { expect, test } from "@playwright/test";
import { getOpportunities, regionFor, toCardOpportunity } from "../../src/data";
import { assessMatch, fitLabel } from "../../src/lib/intel/match";
import type { IntelProfile } from "../../src/lib/intel/profile";
import { programmeCanonicalPath } from "../../src/lib/search";
import { recencyOf } from "../../src/lib/recency";

const TODAY = "2026-10-15";
const PROFILES: IntelProfile[] = [
  { country: "", level: "", fields: [], course: "", cgpa: null, goals: [], constraints: {} },
  { country: "NG", level: "postgraduate", fields: ["engineering"], course: "Engineering", cgpa: { value: 4.2, scale: 5 }, goals: ["scholarship"], constraints: { fullFundingOnly: true } },
  { country: "KE", level: "undergraduate", fields: ["law", "arts"], course: "Law", cgpa: { value: 3.1, scale: 4 }, goals: [], constraints: { destinations: ["GB", "DE"] } },
  { country: "US", level: "secondary", fields: [], course: "", cgpa: null, goals: ["competition"], constraints: {} },
];

test.describe("R0 slim card props", () => {
  test("a card object gives the same fit label, eligibility, region, link and check date as the full listing", () => {
    const all = getOpportunities();
    expect(all.length).toBeGreaterThan(0);
    for (const o of all) {
      const card = toCardOpportunity(o);
      for (const p of PROFILES) {
        const full = assessMatch(o, p, TODAY);
        const slim = assessMatch(card, p, TODAY);
        expect(fitLabel(slim), `${o.slug} fit label`).toBe(fitLabel(full));
        expect(slim.eligibility.state, `${o.slug} eligibility`).toBe(full.eligibility.state);
        expect(slim.eligibility.evidenceState, `${o.slug} evidence`).toBe(full.eligibility.evidenceState);
        expect(regionFor(card, p.country)).toBe(regionFor(o, p.country));
      }
      expect(programmeCanonicalPath(card)).toBe(programmeCanonicalPath(o));
      expect(recencyOf(card.lastVerified, TODAY)).toEqual(recencyOf(o.lastVerified, TODAY));
    }
  });

  test("a card object leaves out what cards never render and is much smaller", () => {
    const all = getOpportunities();
    const full = JSON.stringify(all.map((o) => o)).length;
    const slim = JSON.stringify(all.map(toCardOpportunity)).length;
    expect(slim).toBeLessThan(full * 0.4);
    for (const o of all) {
      const card = toCardOpportunity(o) as Record<string, unknown>;
      for (const key of ["requirements", "sources", "article", "officialUrl", "amountText", "provider", "statementPrompt", "scamSignals"]) expect(card[key], `${o.slug}.${key}`).toBeUndefined();
      const v = card.verification as Record<string, Record<string, unknown>> | undefined;
      for (const check of Object.values(v ?? {})) expect(Object.keys(check).every((k) => k === "status" || k === "checkedAt")).toBe(true);
    }
  });
});
