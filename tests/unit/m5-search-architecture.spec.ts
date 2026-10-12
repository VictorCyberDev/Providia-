import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import { normalizeSearchQuery, searchIndexability, searchOpportunities, toSearchDocument } from "../../src/lib/search";

function opportunity(over: Partial<Opportunity> = {}): Opportunity {
  return {
    id: "legacy-award-2027",
    slug: "legacy-award-2027",
    title: "Global Engineering Award 2027",
    shortTitle: "Global Engineering Award",
    summary: "Funding for engineering students.",
    provider: "Example Foundation",
    trust: "unverified",
    country: "GB",
    continent: "europe",
    levels: ["postgraduate"],
    fields: ["engineering"],
    funding: "full",
    amountText: "Full tuition",
    deadline: "2027-06-30",
    badges: [],
    eligibility: { countries: ["NG", "GH"] },
    requirements: [],
    officialUrl: "https://example.org/award",
    lastVerified: "2026-10-12",
    scamSignals: [],
    domain: {
      providerId: "provider:example-foundation",
      providerSlug: "example-foundation",
      programmeId: "programme:global-engineering-award",
      programmeSlug: "global-engineering-award",
      cycleId: "cycle:global-engineering-award:2027",
      cycleKey: "2027",
      kind: "scholarship",
      legacySlug: "legacy-award-2027",
    },
    ...over,
  };
}

test.describe("M5 global search architecture", () => {
  test("projects permanent domain identity while preserving the legacy public canonical", () => {
    const doc = toSearchDocument(opportunity());
    expect(doc.providerId).toBe("provider:example-foundation");
    expect(doc.programmeId).toBe("programme:global-engineering-award");
    expect(doc.cycleId).toBe("cycle:global-engineering-award:2027");
    expect(doc.canonicalPath).toBe("/s/legacy-award-2027");
  });

  test("normalizes explicit facets and keeps free-text search deterministic", () => {
    expect(normalizeSearchQuery({ q: "  Engineering   Award ", nationality: "ng", study: "gb", level: "POSTGRADUATE" })).toEqual({
      q: "Engineering Award",
      nationality: "NG",
      study: "GB",
      level: "postgraduate",
      field: "",
      funding: "",
      kind: "",
      sort: "relevance",
    });
  });

  test("excludes warning and closed listings, applies explicit facts, and ranks lexical relevance", () => {
    const exact = opportunity();
    const weaker = opportunity({
      id: "other-2027",
      slug: "other-2027",
      title: "International Scholarship 2027",
      shortTitle: "International Scholarship",
      summary: "Open to engineering students around the world.",
      domain: { ...opportunity().domain!, cycleId: "cycle:other:2027", programmeId: "programme:other", programmeSlug: "other", legacySlug: "other-2027" },
    });
    const warning = opportunity({ id: "warning", slug: "warning", trust: "warning", domain: { ...opportunity().domain!, cycleId: "cycle:warning:2027", legacySlug: "warning" } });
    const closed = opportunity({ id: "closed", slug: "closed", deadline: "2026-01-01", domain: { ...opportunity().domain!, cycleId: "cycle:closed:2026", legacySlug: "closed" } });

    const result = searchOpportunities([weaker, warning, exact, closed], { q: "engineering award", nationality: "NG", study: "GB", funding: "full" }, "2026-10-13");
    expect(result.items.map((item) => item.slug)).toEqual(["legacy-award-2027", "other-2027"]);
    expect(result.documents.every((doc) => doc.country === "GB" && doc.funding === "full")).toBe(true);
  });

  test("keeps arbitrary search/filter states out of the index", () => {
    expect(searchIndexability({})).toEqual({ index: true, follow: true, canonical: "/scholarships", reason: "curated-hub" });
    expect(searchIndexability({ q: "engineering" })).toEqual({ index: false, follow: true, canonical: "/scholarships", reason: "internal-search" });
    expect(searchIndexability({ nationality: "NG", study: "GB" })).toEqual({ index: false, follow: true, canonical: "/scholarships", reason: "parameterized-filter" });
    expect(searchIndexability({ campaign: "anything" })).toEqual({ index: false, follow: true, canonical: "/scholarships", reason: "unknown-parameters" });
  });

  test("emits stable facet counts from the filtered result set", () => {
    const second = opportunity({
      id: "science-2027",
      slug: "science-2027",
      fields: ["science"],
      funding: "partial",
      country: "CA",
      domain: { ...opportunity().domain!, cycleId: "cycle:science:2027", programmeId: "programme:science", programmeSlug: "science", legacySlug: "science-2027", kind: "grant" },
    });
    const result = searchOpportunities([opportunity(), second], {}, "2026-10-13");
    expect(result.facets.study).toEqual([
      { value: "CA", count: 1 },
      { value: "GB", count: 1 },
    ]);
    expect(result.facets.funding).toEqual([
      { value: "full", count: 1 },
      { value: "partial", count: 1 },
    ]);
  });
});
