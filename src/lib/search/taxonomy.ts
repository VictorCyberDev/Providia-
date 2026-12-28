import { DEMO_TODAY, type Opportunity } from "@/data";
import type { SearchKind } from "./types";

export type SearchTaxonomySlug = "opportunities" | "scholarships" | "fellowships" | "grants" | "competitions" | "internships" | "accelerators";

export interface SearchTaxonomy {
  slug: SearchTaxonomySlug;
  title: string;
  description: string;
  kinds: SearchKind[] | null;
}

export const SEARCH_TAXONOMIES: SearchTaxonomy[] = [
  {
    slug: "opportunities",
    title: "Funding opportunities",
    description: "Scholarships, fellowships, grants, competitions, internships and accelerators with deadlines and official sources.",
    kinds: null,
  },
  {
    slug: "scholarships",
    title: "Scholarships",
    description: "Scholarships, bursaries and education awards for students around the world.",
    kinds: ["scholarship", "bursary", "award"],
  },
  {
    slug: "fellowships",
    title: "Fellowships",
    description: "Open fellowships and funded professional or research programmes.",
    kinds: ["fellowship", "research_opportunity", "exchange", "training", "conference"],
  },
  {
    slug: "grants",
    title: "Grants",
    description: "Open grants and funding programmes with official-source details and deadlines.",
    kinds: ["grant"],
  },
  {
    slug: "competitions",
    title: "Competitions",
    description: "Competitions and awards with funding, prizes or career opportunities.",
    kinds: ["competition"],
  },
  {
    slug: "internships",
    title: "Internships and graduate programmes",
    description: "Internships, traineeships and graduate programmes open to students and early-career applicants.",
    kinds: ["internship", "graduate_programme", "traineeship"],
  },
  {
    slug: "accelerators",
    title: "Accelerators",
    description: "Accelerators and founder programmes offering funding, support or structured growth opportunities.",
    kinds: ["accelerator"],
  },
];

export const taxonomyBySlug = (slug: string) => SEARCH_TAXONOMIES.find((taxonomy) => taxonomy.slug === slug);

export function kindOfOpportunity(o: Opportunity): SearchKind {
  return (o.domain?.kind ?? (o.type === "graduate_program" ? "graduate_programme" : o.type === "research" ? "research_opportunity" : o.type ?? "other")) as SearchKind;
}

export function taxonomyForKind(kind: SearchKind): SearchTaxonomySlug {
  if (["scholarship", "bursary", "award"].includes(kind)) return "scholarships";
  if (["fellowship", "research_opportunity", "exchange", "training", "conference"].includes(kind)) return "fellowships";
  if (kind === "grant") return "grants";
  if (kind === "competition") return "competitions";
  if (["internship", "graduate_programme", "traineeship"].includes(kind)) return "internships";
  if (kind === "accelerator") return "accelerators";
  return "opportunities";
}

const CANONICAL_PROGRAMME_ALIASES: Record<string, string> = {
  "globe-global-change-ecology": "globe-global-change-ecology",
  "research-intake-200-033-globe-erasmus-mundus-global-change-ecology-2027": "globe-global-change-ecology",
  "glodep-global-development-policy": "glodep-global-development-policy",
  "research-intake-200-030-glodep-erasmus-mundus-global-development-policy-2027": "glodep-global-development-policy",
  "densys-smart-energy-systems": "densys-smart-energy-systems",
  "densys-erasmus-mundus-smart-energy-systems-2027": "densys-smart-energy-systems",
  "emildai-law-data-ai": "emildai-law-data-ai",
  "emildai-erasmus-mundus-law-data-and-ai-2027": "emildai-law-data-ai",
  "replay-erasmus-mundus-game-design-2027": "replay-erasmus-mundus-game-design-2027",
  "research-intake-200-047-replay-erasmus-mundus-game-design-2027": "replay-erasmus-mundus-game-design-2027",
  "euroculture": "euroculture",
  "research-intake-200-044-euroculture-erasmus-mundus-cultural-studies-2027": "euroculture",
  "emle-law-economics": "emle-law-economics",
  "european-master-in-law-and-economics-2027-28": "emle-law-economics",
  "docnomadsplus-documentary-film": "docnomadsplus-documentary-film",
  "research-intake-200-042-docnomadsplus-erasmus-mundus-documentary-film-2027": "docnomadsplus-documentary-film",
  "resound-sound-media": "resound-sound-media",
  "research-intake-200-045-resound-erasmus-mundus-sound-and-media-2027": "resound-sound-media",
  "europubhealth-plus": "europubhealth-plus",
  "research-intake-200-028-europubhealth-european-public-health-master-scholarship-2027": "europubhealth-plus",
  "clmce-childrens-literature-media": "clmce-childrens-literature-media",
  "research-intake-200-037-clmce-erasmus-mundus-children-s-literature-media-and-culture-2027": "clmce-childrens-literature-media",
  "biopham-pharmaceutical-materials-science": "biopham-pharmaceutical-materials-science",
  "research-intake-200-039-biopham-erasmus-mundus-pharmaceutical-materials-2027": "biopham-pharmaceutical-materials-science",
  "swedish-institute-scholarship-for-global-professionals-2027": "swedish-institute-scholarship-for-global-professionals-2027",
  "swedish-institute-scholarships-2027-for-global-professionals-for-masters-level-s": "swedish-institute-scholarship-for-global-professionals-2027",
};

function canonicalProgrammeAlias(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string | undefined {
  return CANONICAL_PROGRAMME_ALIASES[o.slug] ?? (o.domain?.programmeSlug ? CANONICAL_PROGRAMME_ALIASES[o.domain.programmeSlug] : undefined);
}

export function programmeSlugOf(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string {
  const alias = canonicalProgrammeAlias(o);
  if (alias) return alias;
  return o.domain?.programmeSlug ?? o.slug;
}

/** Duplicate historical identities map to one stable programme identity before sitemap grouping. */
export function programmeIdOf(o: Opportunity): string {
  const canonicalSlug = programmeSlugOf(o);
  if (canonicalProgrammeAlias(o)) return `canonical-programme:${canonicalSlug}`;
  return o.domain?.programmeId ?? `legacy-programme:${o.id}`;
}

/** Evergreen public identity. Taxonomy and cycle changes do not change this URL. */
export function programmeCanonicalPath(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string {
  return `/opportunities/${programmeSlugOf(o)}`;
}

export function programmeCycles(opportunities: Opportunity[], programmeSlug: string): Opportunity[] {
  return opportunities.filter((o) => o.trust !== "warning" && programmeSlugOf(o) === programmeSlug);
}

/** Prefer the canonical legacy record within a merged cycle, then open, upcoming and newest closed cycles. */
function canonicalRecordPreference(opportunity: Opportunity): number {
  return opportunity.slug === programmeSlugOf(opportunity) ? 1 : 0;
}

export function selectProgrammeCycle(cycles: Opportunity[], today = DEMO_TODAY): Opportunity | undefined {
  const publicCycles = cycles.filter((o) => o.trust !== "warning");
  const open = publicCycles
    .filter((o) => o.deadline >= today && (!o.opens || o.opens <= today))
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || canonicalRecordPreference(b) - canonicalRecordPreference(a) || (b.domain?.cycleKey ?? "").localeCompare(a.domain?.cycleKey ?? ""));
  if (open[0]) return open[0];

  const upcoming = publicCycles
    .filter((o) => o.deadline >= today)
    .sort((a, b) => (a.opens ?? a.deadline).localeCompare(b.opens ?? b.deadline) || a.deadline.localeCompare(b.deadline) || canonicalRecordPreference(b) - canonicalRecordPreference(a));
  if (upcoming[0]) return upcoming[0];

  return publicCycles.sort((a, b) => b.deadline.localeCompare(a.deadline) || canonicalRecordPreference(b) - canonicalRecordPreference(a) || (b.domain?.cycleKey ?? "").localeCompare(a.domain?.cycleKey ?? ""))[0];
}

export function currentProgrammeOpportunities(opportunities: Opportunity[], today = DEMO_TODAY): Opportunity[] {
  const grouped = new Map<string, Opportunity[]>();
  for (const opportunity of opportunities) {
    if (opportunity.trust === "warning") continue;
    const id = programmeIdOf(opportunity);
    grouped.set(id, [...(grouped.get(id) ?? []), opportunity]);
  }
  return [...grouped.values()].map((cycles) => selectProgrammeCycle(cycles, today)).filter((o): o is Opportunity => Boolean(o));
}

export function opportunitiesForTaxonomy(opportunities: Opportunity[], slug: SearchTaxonomySlug, today = DEMO_TODAY, openOnly = true): Opportunity[] {
  const taxonomy = taxonomyBySlug(slug);
  if (!taxonomy) return [];
  return currentProgrammeOpportunities(opportunities, today)
    .filter((o) => !openOnly || o.deadline >= today)
    .filter((o) => !taxonomy.kinds || taxonomy.kinds.includes(kindOfOpportunity(o)))
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || programmeIdOf(a).localeCompare(programmeIdOf(b)));
}

/** Demand-controlled index gate: thin taxonomy surfaces remain useful but noindex. */
export function taxonomyIndexable(opportunities: Opportunity[], slug: SearchTaxonomySlug, today = DEMO_TODAY): boolean {
  return opportunitiesForTaxonomy(opportunities, slug, today, true).length >= 3;
}
