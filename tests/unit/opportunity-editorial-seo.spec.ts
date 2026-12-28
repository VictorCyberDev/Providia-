import { expect, test } from "@playwright/test";
import { countryName, getOpportunities, type Opportunity } from "@/data";
import { isIndexableOpportunityArchive } from "@/data/runtime";
import { opportunityDescription, opportunityMetadata, opportunitySearchQueries, opportunityTitle } from "@/lib/seo";
import { currentProgrammeOpportunities, programmeSlugForRequest, programmeSlugOf } from "@/lib/search";

const aliases: Record<string, string> = {
  "tiktok-youth-council-2027": "tiktok-youth-council",
  "tpacolloquium-national-essay-competition-2026": "tpacolloquium-national-essay-competition",
  "knust-educational-pathways-international-2027": "knust-educational-pathways-international",
  "knust-fondazione-edu-2027": "knust-fondazione-edu",
  "bridging-divides-graduate-student-stipend-program-2027": "bridging-divides-graduate-student-stipend-program",
  "finnish-dinner-date-2027": "finnish-dinner-date",
  "the-human-thread-grant-2026": "the-human-thread-grant",
  "better-futures-fellowship-2027": "better-futures-fellowship",
  "epfl-summer-internship-2027": "epfl-summer-internship",
  "milliman-opportunity-non-us-2027": "milliman-opportunity-non-us",
  "milliman-opportunity-us-2027": "milliman-opportunity-us",
  "university-of-vienna-faculty-of-law-fellowship-programme-2027": "university-of-vienna-faculty-of-law-fellowship-programme",
  "purdue-university-summer-undergraduate-research-fellowship-2027": "purdue-university-summer-undergraduate-research-fellowship",
  "internet-society-fellowship-2027": "internet-society-fellowship",
  "research-intake-200-033-globe-erasmus-mundus-global-change-ecology-2027": "globe-global-change-ecology",
  "research-intake-200-030-glodep-erasmus-mundus-global-development-policy-2027": "glodep-global-development-policy",
  "densys-erasmus-mundus-smart-energy-systems-2027": "densys-smart-energy-systems",
  "emildai-erasmus-mundus-law-data-and-ai-2027": "emildai-law-data-ai",
  "research-intake-200-047-replay-erasmus-mundus-game-design-2027": "replay-erasmus-mundus-game-design-2027",
  "research-intake-200-044-euroculture-erasmus-mundus-cultural-studies-2027": "euroculture",
  "european-master-in-law-and-economics-2027-28": "emle-law-economics",
  "research-intake-200-042-docnomadsplus-erasmus-mundus-documentary-film-2027": "docnomadsplus-documentary-film",
  "research-intake-200-045-resound-erasmus-mundus-sound-and-media-2027": "resound-sound-media",
  "research-intake-200-028-europubhealth-european-public-health-master-scholarship-2027": "europubhealth-plus",
  "research-intake-200-037-clmce-erasmus-mundus-children-s-literature-media-and-culture-2027": "clmce-childrens-literature-media",
  "research-intake-200-039-biopham-erasmus-mundus-pharmaceutical-materials-2027": "biopham-pharmaceutical-materials-science",
  "swedish-institute-scholarships-2027-for-global-professionals-for-masters-level-s": "swedish-institute-scholarship-for-global-professionals-2027",
};

test.describe("opportunity editorial SEO", () => {
  test("missing host country is never described as several countries", () => {
    expect(countryName("XX")).toBe("Location not specified");
    expect(countryName("")).toBe("Location not specified");
  });

  test("all audited duplicate and legacy programme aliases resolve to one canonical URL", () => {
    for (const [alias, canonical] of Object.entries(aliases)) {
      expect(programmeSlugForRequest(alias), alias).toBe(canonical);
      expect(programmeSlugForRequest(canonical), canonical).toBe(canonical);
    }
  });

  test("the historical Internet Society fellowship remains an indexable static archive", () => {
    const opportunity = getOpportunities().find((item) => programmeSlugOf(item) === "internet-society-fellowship");
    expect(opportunity).toBeDefined();
    expect(isIndexableOpportunityArchive({ ...opportunity!, archived: true })).toBe(true);
  });

  test("duplicate programme identities collapse to one current programme record", () => {
    const canonical = {
      id: "globe-current", slug: "globe-global-change-ecology", title: "GLOBE",
      trust: "verified", deadline: "2027-01-15",
      domain: { programmeId: "old-globe-id", programmeSlug: "globe-global-change-ecology", cycleKey: "2027" },
    } as unknown as Opportunity;
    const duplicate = {
      id: "globe-intake", slug: "research-intake-200-033-globe-erasmus-mundus-global-change-ecology-2027", title: "GLOBE",
      trust: "verified", deadline: "2027-01-16",
      domain: { programmeId: "old-intake-id", programmeSlug: "research-intake-200-033-globe-erasmus-mundus-global-change-ecology-2027", cycleKey: "2027" },
    } as unknown as Opportunity;
    expect(programmeSlugOf(duplicate)).toBe("globe-global-change-ecology");
    expect(currentProgrammeOpportunities([canonical, duplicate], "2026-12-28")).toHaveLength(1);
  });

  test("every authored opportunity receives a canonical, type-aware title, description and search-intent phrases", () => {
    const opportunities = getOpportunities().filter((o) => o.trust !== "warning");
    expect(opportunities.length).toBeGreaterThan(0);
    for (const opportunity of opportunities) {
      const title = opportunityTitle(opportunity);
      const description = opportunityDescription(opportunity);
      const queries = opportunitySearchQueries(opportunity);
      const metadata = opportunityMetadata(opportunity, `/opportunities/${opportunity.slug}`);
      expect(title.length, opportunity.slug).toBeLessThanOrEqual(72);
      expect(description.length, opportunity.slug).toBeLessThanOrEqual(158);
      expect(description.length, opportunity.slug).toBeGreaterThan(50);
      expect(queries.length, opportunity.slug).toBeGreaterThanOrEqual(4);
      expect(queries).toContain(opportunity.shortTitle || opportunity.title);
      expect(metadata.alternates?.canonical).toBe(`/opportunities/${opportunity.slug}`);
      expect(metadata.keywords).toEqual(queries);
    }
  });
});
