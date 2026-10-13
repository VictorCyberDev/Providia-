import { expect, test } from "@playwright/test";
import { getOpportunities } from "../../src/data";
import { programmeCanonicalPath, programmeIdOf, programmeSlugOf, toSearchDocument } from "../../src/lib/search";

test.describe("M5 real-corpus search integrity", () => {
  test("every opportunity carries permanent Provider → Programme → Cycle identity", () => {
    const opportunities = getOpportunities();
    expect(opportunities.length).toBeGreaterThan(0);
    for (const opportunity of opportunities) {
      expect(opportunity.domain, `${opportunity.slug} is missing M2 domain identity`).toBeTruthy();
      expect(opportunity.domain?.providerId).toBeTruthy();
      expect(opportunity.domain?.programmeId).toBeTruthy();
      expect(opportunity.domain?.programmeSlug).toBeTruthy();
      expect(opportunity.domain?.cycleId).toBeTruthy();
      expect(opportunity.domain?.legacySlug).toBe(opportunity.slug);
    }
  });

  test("cycle identities are unique and one programme slug never names two programme IDs", () => {
    const opportunities = getOpportunities();
    const cycleIds = opportunities.map((opportunity) => opportunity.domain!.cycleId);
    expect(new Set(cycleIds).size, "duplicate permanent cycle IDs would make search nondeterministic").toBe(cycleIds.length);

    const slugOwners = new Map<string, string>();
    for (const opportunity of opportunities) {
      const slug = programmeSlugOf(opportunity);
      const id = programmeIdOf(opportunity);
      const existing = slugOwners.get(slug);
      expect(existing && existing !== id ? `${slug} maps to both ${existing} and ${id}` : null).toBeNull();
      slugOwners.set(slug, id);
    }
  });

  test("each permanent programme has exactly one evergreen canonical", () => {
    const canonicals = new Map<string, string>();
    for (const opportunity of getOpportunities().filter((item) => item.trust !== "warning")) {
      const id = programmeIdOf(opportunity);
      const canonical = programmeCanonicalPath(opportunity);
      const existing = canonicals.get(id);
      expect(existing && existing !== canonical ? `${id} has multiple canonicals` : null).toBeNull();
      canonicals.set(id, canonical);
      expect(canonical).toBe(`/opportunities/${programmeSlugOf(opportunity)}`);
    }
    expect(new Set(canonicals.values()).size).toBe(canonicals.size);
  });

  test("every legacy cycle URL remains recorded as an alias of its programme canonical", () => {
    for (const opportunity of getOpportunities()) {
      const document = toSearchDocument(opportunity);
      expect(document.legacySlug).toBe(opportunity.slug);
      expect(document.legacyPath).toBe(`/s/${opportunity.slug}`);
      expect(document.canonicalPath).toBe(programmeCanonicalPath(opportunity));
    }
  });
});
