import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { editorialProfile, opportunitySearchTerms, preparationResources } from "../../src/lib/opportunity-editorial";
import { opportunityMetadata } from "../../src/lib/seo";
import { currentProgrammeOpportunities, programmeIdOf, programmeSlugOf } from "../../src/lib/search/taxonomy";

const base = OPPORTUNITIES[0];

test.describe("opportunity editorial publishing", () => {
  test("competition metadata and page profile do not inherit scholarship language", () => {
    const opportunity = {
      ...base,
      title: "Global Youth Innovation Challenge",
      shortTitle: "Youth Innovation Challenge",
      provider: "Example Foundation",
      type: "competition" as const,
      domain: { ...base.domain!, kind: "competition" as const, programmeSlug: "youth-innovation-challenge" },
      country: "GB",
      summary: "A global innovation competition for early-career founders.",
      amountText: "Prize support for selected finalists",
      verification: { ...base.verification!, funding: { status: "confirmed" as const } },
    };
    const profile = editorialProfile(opportunity);
    const metadata = opportunityMetadata(opportunity, "/opportunities/youth-innovation-challenge");
    expect(profile.singular).toBe("competition");
    expect(profile.related).toContain("competitions");
    expect(String(metadata.title).toLowerCase()).toContain("competition");
    expect(String(metadata.title).toLowerCase()).not.toContain("scholarship");
    expect(metadata.keywords).toContain("Global Youth Innovation Challenge");
    expect(opportunitySearchTerms(opportunity)).toContain("application deadline");
  });

  test("preparation resources are specific to grants and research opportunities", () => {
    const grant = { ...base, type: "grant" as const, domain: { ...base.domain!, kind: "grant" as const } };
    const research = { ...base, type: "research" as const, domain: { ...base.domain!, kind: "research_opportunity" as const } };
    expect(preparationResources(grant).some((resource) => resource.href === "/learn/grant-applications")).toBeTruthy();
    expect(preparationResources(research).some((resource) => resource.href === "/learn/research-proposals")).toBeTruthy();
  });

  test("the 13 confirmed duplicate URL clusters resolve to one canonical programme identity", () => {
    const aliases = [
      ["globe-global-change-ecology", "research-intake-200-033-globe-erasmus-mundus-global-change-ecology-2027", "globe-global-change-ecology"],
      ["glodep-global-development-policy", "research-intake-200-030-glodep-erasmus-mundus-global-development-policy-2027", "glodep-global-development-policy"],
      ["densys-smart-energy-systems", "densys-erasmus-mundus-smart-energy-systems-2027", "densys-smart-energy-systems"],
      ["emildai-law-data-ai", "emildai-erasmus-mundus-law-data-and-ai-2027", "emildai-law-data-ai"],
      ["replay-erasmus-mundus-game-design-2027", "research-intake-200-047-replay-erasmus-mundus-game-design-2027", "replay-erasmus-mundus-game-design-2027"],
      ["euroculture", "research-intake-200-044-euroculture-erasmus-mundus-cultural-studies-2027", "euroculture"],
      ["emle-law-economics", "european-master-in-law-and-economics-2027-28", "emle-law-economics"],
      ["docnomadsplus-documentary-film", "research-intake-200-042-docnomadsplus-erasmus-mundus-documentary-film-2027", "docnomadsplus-documentary-film"],
      ["resound-sound-media", "research-intake-200-045-resound-erasmus-mundus-sound-and-media-2027", "resound-sound-media"],
      ["europubhealth-plus", "research-intake-200-028-europubhealth-european-public-health-master-scholarship-2027", "europubhealth-plus"],
      ["clmce-childrens-literature-media", "research-intake-200-037-clmce-erasmus-mundus-children-s-literature-media-and-culture-2027", "clmce-childrens-literature-media"],
      ["biopham-pharmaceutical-materials-science", "research-intake-200-039-biopham-erasmus-mundus-pharmaceutical-materials-2027", "biopham-pharmaceutical-materials-science"],
      ["swedish-institute-scholarship-for-global-professionals-2027", "swedish-institute-scholarships-2027-for-global-professionals-for-masters-level-s", "swedish-institute-scholarship-for-global-professionals-2027"],
    ];
    for (const [canonical, duplicate, expected] of aliases) {
      const a = { slug: canonical, domain: { programmeSlug: canonical } };
      const b = { slug: duplicate, domain: { programmeSlug: duplicate } };
      expect(programmeSlugOf(a)).toBe(expected);
      expect(programmeSlugOf(b)).toBe(expected);
      const one = { ...base, slug: canonical, id: canonical, domain: { ...base.domain!, programmeSlug: canonical, programmeId: "old-a" } };
      const two = { ...base, slug: duplicate, id: duplicate, domain: { ...base.domain!, programmeSlug: duplicate, programmeId: "old-b" } };
      expect(programmeIdOf(one)).toBe(programmeIdOf(two));
      expect(currentProgrammeOpportunities([one, two])).toHaveLength(1);
    }
  });
});
