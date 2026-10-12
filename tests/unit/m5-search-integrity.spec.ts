import { expect, test } from "@playwright/test";
import { getOpportunities } from "../../src/data";
import { toSearchDocument } from "../../src/lib/search";

test.describe("M5 real-corpus search integrity", () => {
  test("every opportunity carries permanent Provider → Programme → Cycle identity", () => {
    const opportunities = getOpportunities();
    expect(opportunities.length).toBeGreaterThan(0);
    for (const opportunity of opportunities) {
      expect(opportunity.domain, `${opportunity.slug} is missing M2 domain identity`).toBeTruthy();
      expect(opportunity.domain?.providerId).toBeTruthy();
      expect(opportunity.domain?.programmeId).toBeTruthy();
      expect(opportunity.domain?.cycleId).toBeTruthy();
      expect(opportunity.domain?.legacySlug).toBe(opportunity.slug);
    }
  });

  test("cycle identities and current public canonicals are unique", () => {
    const documents = getOpportunities().map(toSearchDocument);
    const cycleIds = documents.map((doc) => doc.cycleId);
    const canonicals = documents.map((doc) => doc.canonicalPath);
    expect(new Set(cycleIds).size, "duplicate permanent cycle IDs would make search nondeterministic").toBe(cycleIds.length);
    expect(new Set(canonicals).size, "duplicate public canonicals would collapse separate search documents").toBe(canonicals.length);
  });

  test("the M5 projection preserves every existing legacy opportunity URL", () => {
    for (const opportunity of getOpportunities()) {
      const document = toSearchDocument(opportunity);
      expect(document.legacySlug).toBe(opportunity.slug);
      expect(document.canonicalPath).toBe(`/s/${opportunity.slug}`);
    }
  });
});
