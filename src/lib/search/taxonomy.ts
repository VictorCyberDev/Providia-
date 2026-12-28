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
  { slug: "opportunities", title: "Opportunities", description: "Scholarships, fellowships, grants, competitions, internships and professional programmes, with deadlines and original provider sources.", kinds: null },
  { slug: "scholarships", title: "Scholarships", description: "Scholarships, bursaries and education awards for students around the world.", kinds: ["scholarship", "bursary", "award"] },
  { slug: "fellowships", title: "Fellowships", description: "Research, professional and leadership fellowships with eligibility, programme details and official sources.", kinds: ["fellowship", "research_opportunity", "exchange", "training", "conference"] },
  { slug: "grants", title: "Grants", description: "Research, project and community grants with award conditions, deadlines and official application information.", kinds: ["grant"] },
  { slug: "competitions", title: "Competitions", description: "Essay, innovation, research, creative and other competitions with entry rules, prizes and deadlines.", kinds: ["competition"] },
  { slug: "internships", title: "Internships and graduate programmes", description: "Internships, traineeships, apprenticeships and graduate programmes for students and early-career applicants.", kinds: ["internship", "graduate_programme", "traineeship", "apprenticeship"] },
  { slug: "accelerators", title: "Accelerators", description: "Accelerators and founder programmes offering structured support, mentorship and potential funding.", kinds: ["accelerator"] },
];

export const taxonomyBySlug = (slug: string) => SEARCH_TAXONOMIES.find((taxonomy) => taxonomy.slug === slug);

/**
 * Confirmed duplicate programme URLs and legacy cycle slugs from the December 2026 Search Console audit.
 * Each legacy URL resolves to one durable programme identity. The canonical choice
 * preserves the established short programme URL; the longer research-intake aliases
 * are retained as redirects, not separate indexable articles.
 */
const PROGRAMME_URL_ALIASES: Record<string, string> = {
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

const CONSOLIDATED_PROGRAMMES = new Set(Object.values(PROGRAMME_URL_ALIASES));
const canonicalProgramme = (slug: string) => PROGRAMME_URL_ALIASES[slug] ?? slug;
const consolidatedId = (slug: string) => `programme:consolidated:${slug}`;

export function programmeSlugForRequest(slug: string): string {
  return canonicalProgramme(slug);
}

export function kindOfOpportunity(o: Opportunity): SearchKind {
  return (o.domain?.kind ?? (o.type === "graduate_program" ? "graduate_programme" : o.type === "research" ? "research_opportunity" : o.type ?? "other")) as SearchKind;
}

export function taxonomyForKind(kind: SearchKind): SearchTaxonomySlug {
  if (["scholarship", "bursary", "award"].includes(kind)) return "scholarships";
  if (["fellowship", "research_opportunity", "exchange", "training", "conference"].includes(kind)) return "fellowships";
  if (kind === "grant") return "grants";
  if (kind === "competition") return "competitions";
  if (["internship", "graduate_programme", "traineeship", "apprenticeship"].includes(kind)) return "internships";
  if (kind === "accelerator") return "accelerators";
  return "opportunities";
}

export function programmeSlugOf(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string {
  const slug = canonicalProgramme(o.slug);
  return CONSOLIDATED_PROGRAMMES.has(slug) || PROGRAMME_URL_ALIASES[o.slug]
    ? slug
    : o.domain?.programmeSlug ?? o.slug;
}

export function programmeIdOf(o: Opportunity): string {
  const slug = programmeSlugOf(o);
  return CONSOLIDATED_PROGRAMMES.has(slug)
    ? consolidatedId(slug)
    : o.domain?.programmeId ?? `legacy-programme:${o.id}`;
}

/** Evergreen public identity. Taxonomy changes never change this URL. */
export function programmeCanonicalPath(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string {
  return `/opportunities/${programmeSlugOf(o)}`;
}

export function programmeCycles(opportunities: Opportunity[], programmeSlug: string): Opportunity[] {
  const canonical = canonicalProgramme(programmeSlug);
  return opportunities.filter((o) => o.trust !== "warning" && programmeSlugOf(o) === canonical);
}

/** Prefer an open cycle, then an announced/upcoming cycle, then the most recently closed cycle. */
export function selectProgrammeCycle(cycles: Opportunity[], today = DEMO_TODAY): Opportunity | undefined {
  const publicCycles = cycles.filter((o) => o.trust !== "warning");
  const open = publicCycles
    .filter((o) => o.deadline >= today && (!o.opens || o.opens <= today))
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || (b.domain?.cycleKey ?? "").localeCompare(a.domain?.cycleKey ?? ""));
  if (open[0]) return open[0];

  const upcoming = publicCycles
    .filter((o) => o.deadline >= today)
    .sort((a, b) => (a.opens ?? a.deadline).localeCompare(b.opens ?? b.deadline) || a.deadline.localeCompare(b.deadline));
  if (upcoming[0]) return upcoming[0];

  return publicCycles.sort((a, b) => b.deadline.localeCompare(a.deadline) || (b.domain?.cycleKey ?? "").localeCompare(a.domain?.cycleKey ?? ""))[0];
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
