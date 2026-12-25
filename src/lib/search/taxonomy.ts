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
    kinds: ["fellowship"],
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
    description: "Internships, apprenticeships, traineeships and graduate programmes open to students and early-career applicants.",
    kinds: ["internship", "apprenticeship", "traineeship"],
  },
  {
    slug: "accelerators",
    title: "Accelerators",
    description: "Accelerators and founder programmes offering funding, support or structured growth opportunities.",
    kinds: ["accelerator"],
  },
  {
    slug: "opportunities",
    title: "Other opportunities",
    description: "Training programmes, research positions, exchanges, conferences, graduate programmes and jobs that do not belong in scholarship or fellowship categories.",
    kinds: ["research_opportunity", "exchange", "training", "conference", "graduate_programme", "job", "other"],
  },
];

export const taxonomyBySlug = (slug: string) => SEARCH_TAXONOMIES.find((taxonomy) => taxonomy.slug === slug);

export function kindOfOpportunity(o: Opportunity): SearchKind {
  return (o.domain?.kind ?? (o.type === "graduate_program" ? "graduate_programme" : o.type === "research" ? "research_opportunity" : o.type ?? "other")) as SearchKind;
}

export function taxonomyForKind(kind: SearchKind): SearchTaxonomySlug {
  if (["scholarship", "bursary", "award"].includes(kind)) return "scholarships";
  if (kind === "fellowship") return "fellowships";
  if (kind === "grant") return "grants";
  if (kind === "competition") return "competitions";
  if (["internship", "apprenticeship", "traineeship"].includes(kind)) return "internships";
  if (kind === "accelerator") return "accelerators";
  // Training, research positions, exchanges, conferences and jobs are not scholarships or fellowships.
  return "opportunities";
}

/** Human-readable labels for the actual opportunity type; never collapse every listing into a scholarship. */
export function opportunityKindLabel(kind: SearchKind): string {
  const labels: Record<SearchKind, string> = {
    scholarship: "scholarship",
    bursary: "bursary",
    fellowship: "fellowship",
    grant: "grant",
    award: "award",
    competition: "competition",
    internship: "internship",
    graduate_programme: "graduate programme",
    traineeship: "traineeship",
    apprenticeship: "apprenticeship",
    job: "job",
    accelerator: "accelerator programme",
    research_opportunity: "research opportunity",
    exchange: "exchange programme",
    training: "training programme",
    conference: "conference",
    other: "opportunity",
  };
  return labels[kind] ?? "opportunity";
}

export function programmeSlugOf(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string {
  return o.domain?.programmeSlug ?? o.slug;
}

export function programmeIdOf(o: Opportunity): string {
  return o.domain?.programmeId ?? `legacy-programme:${o.id}`;
}

/** Evergreen public identity. Taxonomy changes never change this URL. */
export function programmeCanonicalPath(o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string {
  return `/opportunities/${programmeSlugOf(o)}`;
}

export function programmeCycles(opportunities: Opportunity[], programmeSlug: string): Opportunity[] {
  return opportunities.filter((o) => o.trust !== "warning" && programmeSlugOf(o) === programmeSlug);
}

/** Prefer an open cycle, then an announced/upcoming cycle, then the most recently closed cycle. */
export function selectProgrammeCycle(cycles: Opportunity[], today = DEMO_TODAY): Opportunity | undefined {
  const visibleCycles = cycles.filter((o) => o.trust !== "warning");
  const verifiedCycles = visibleCycles.filter((o) => o.trust === "verified");
  const publicCycles = verifiedCycles.length ? verifiedCycles : visibleCycles;
  const dateEligible = (o: Opportunity) => o.deadline ? o.deadline >= today : o.rollingIntake === true;
  const open = publicCycles
    .filter((o) => dateEligible(o) && (!o.opens || o.opens <= today))
    .sort((a, b) => (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31") || (b.domain?.cycleKey ?? "").localeCompare(a.domain?.cycleKey ?? ""));
  if (open[0]) return open[0];

  const upcoming = publicCycles
    .filter((o) => dateEligible(o) && Boolean(o.opens) && (o.opens ?? "") > today)
    .sort((a, b) => (a.opens ?? "9999-12-31").localeCompare(b.opens ?? "9999-12-31") || (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31"));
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
  return currentProgrammeOpportunities(opportunities.filter((o) => o.trust === "verified"), today)
    .filter((o) => !openOnly || (o.deadline ? o.deadline >= today : o.rollingIntake === true))
    .filter((o) => !taxonomy.kinds || taxonomy.kinds.includes(kindOfOpportunity(o)))
    .sort((a, b) => (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31") || programmeIdOf(a).localeCompare(programmeIdOf(b)));
}

/** Demand-controlled index gate: thin taxonomy surfaces remain useful but noindex. */
export function taxonomyIndexable(opportunities: Opportunity[], slug: SearchTaxonomySlug, today = DEMO_TODAY): boolean {
  return opportunitiesForTaxonomy(opportunities, slug, today, true).length >= 3;
}
