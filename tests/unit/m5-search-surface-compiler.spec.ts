import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import { compileSearchSurfaces, detectCannibalization, resolveQueryOwnership, type SearchSurfaceCandidate } from "../../src/lib/search";

function opportunity(): Opportunity {
  return {
    id: "award-2027",
    slug: "award-2027",
    title: "Example Award 2027",
    shortTitle: "Example Award",
    summary: "Example funding.",
    provider: "Example Foundation",
    trust: "unverified",
    country: "GB",
    continent: "europe",
    levels: ["postgraduate"],
    fields: ["science"],
    funding: "full",
    amountText: "Full funding",
    deadline: "2027-06-30",
    badges: [],
    eligibility: { countries: "any" },
    requirements: [],
    officialUrl: "https://example.org",
    lastVerified: "2026-10-12",
    scamSignals: [],
    domain: {
      providerId: "provider:example",
      providerSlug: "example",
      programmeId: "programme:example-award",
      programmeSlug: "example-award",
      cycleId: "cycle:example-award:2027",
      cycleKey: "2027",
      kind: "scholarship",
      legacySlug: "award-2027",
    },
  };
}

test.describe("M5 Search Surface Compiler", () => {
  test("never turns raw demand into a new indexable URL", () => {
    const compiled = compileSearchSurfaces([opportunity()], [], [{ query: "ai scholarships for lagos students", source: "zero_result", score: 91 }], "2026-10-13");
    expect(compiled.observations[0]).toMatchObject({ ownerPath: null, action: "observe" });
    expect(compiled.surfaces.some((surface) => surface.path.includes("ai-scholarships-for-lagos-students"))).toBe(false);
  });

  test("maps a demand signal to an explicit existing owner only when an intent key is supplied", () => {
    const compiled = compileSearchSurfaces([opportunity()], [], [{ query: "Example Award", source: "search_console", score: 80, intentKey: "programme:example-award" }], "2026-10-13");
    expect(compiled.observations[0]).toMatchObject({ ownerPath: "/opportunities/example-award", action: "improve-owner" });
  });

  test("detects cannibalization and deterministically selects one owner", () => {
    const surfaces: SearchSurfaceCandidate[] = [
      { id: "a", type: "topic", path: "/a", intentKey: "topic:fully-funded", priority: 80, inventoryCount: 10, indexable: true, decision: "index", reasons: [] },
      { id: "b", type: "country", path: "/b", intentKey: "topic:fully-funded", priority: 70, inventoryCount: 10, indexable: true, decision: "index", reasons: [] },
    ];
    const ownership = resolveQueryOwnership(surfaces);
    expect(ownership[0]).toEqual({ intentKey: "topic:fully-funded", ownerPath: "/a", competingPaths: ["/b"] });
    expect(detectCannibalization(ownership)).toEqual([{ intentKey: "topic:fully-funded", ownerPath: "/a", competingPaths: ["/b"] }]);
  });

  test("thin taxonomy surfaces are noindex instead of being generated for SEO", () => {
    const compiled = compileSearchSurfaces([opportunity()], [], [], "2026-10-13");
    const grants = compiled.surfaces.find((surface) => surface.path === "/grants");
    expect(grants).toMatchObject({ indexable: false, decision: "noindex" });
  });
});
