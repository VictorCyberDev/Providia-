import type { CareerFramework } from "@/domain/career/types";
import type { LearningPath } from "@/domain/learn/path";
import type { Opportunity } from "@/data/types";
import type { AssetDraft } from "@/domain/authority/types";

/** Editorial franchises (M21): typed formats, each with its own compiler. */
export const FRANCHISES = [
  "providia_today",
  "closing_soon",
  "opportunity_of_the_day",
  "career_question",
  "skill_signal",
  "career_pathway",
  "application_clinic",
  "work_simulation_spotlight",
  "new_opportunity",
  "verified_change",
] as const;
export type Franchise = (typeof FRANCHISES)[number];

export interface FranchiseInfo {
  title: string;
  /** news = driven by something that happened (a verification, a change, a deadline); spotlight = evergreen utility featured by a fixed rule. */
  nature: "edition" | "news" | "spotlight";
  description: string;
}

export const FRANCHISE_INFO: Record<Franchise, FranchiseInfo> = {
  providia_today: { title: "Providia Today", nature: "edition", description: "The day's edition: what was newly checked, what changed, what closes soon, and what is open now." },
  closing_soon: { title: "Closing Soon", nature: "news", description: "Checked opportunities with a confirmed deadline in the next two weeks." },
  opportunity_of_the_day: { title: "Opportunity of the Day", nature: "spotlight", description: "One checked, open, non-sponsored opportunity, picked by a fixed published rule." },
  career_question: { title: "Career Question", nature: "spotlight", description: "A role people ask about, answered from Providia's authored career framework." },
  skill_signal: { title: "Skill Signal", nature: "spotlight", description: "One skill, the courses that teach it and the roles in the framework that need it." },
  career_pathway: { title: "Career Pathway", nature: "spotlight", description: "An ordered learning path with its milestones." },
  application_clinic: { title: "Application Clinic", nature: "spotlight", description: "The confirmed requirements of one open opportunity as a checklist." },
  work_simulation_spotlight: { title: "Work Simulation Spotlight", nature: "spotlight", description: "A practice work simulation: scope, time and the skills it can evidence." },
  new_opportunity: { title: "New Opportunity", nature: "news", description: "A listing Providia confirmed on its official page in the last week." },
  verified_change: { title: "Recorded Change", nature: "news", description: "A recorded change to a listing, found when Providia re-checked its official page." },
};

/** A normalised demand object from the growth runtime (M18/M19). Demand shows what people ask; it never proves anything is true. */
export interface DemandInput {
  id: string;
  intent: string;
  audience: string;
  geography: string;
  lifecycleStage: string;
  priorityScore: number | null;
  /** Distinct users behind it. Anything under 5 is ignored here as a second k-anonymity guard. */
  distinctUsers: number | null;
}

export interface CourseInput {
  slug: string;
  version: string;
  title: string;
  estimatedHours: number;
  lastReviewed: string;
  level: string;
  skills: Array<{ skill: string; upTo: string }>;
  roles: string[];
}

export interface SimulationInput {
  id: string;
  version: string;
  title: string;
  summary: string;
  syntheticNotice: string;
  estimatedMinutes: number;
  skills: string[];
}

export interface NewsroomInput {
  /** The edition date, ISO. Nothing in the compilers reads a clock. */
  date: string;
  opportunities: Opportunity[];
  frameworks: CareerFramework[];
  courses: CourseInput[];
  paths: LearningPath[];
  simulations: SimulationInput[];
  demand: DemandInput[];
}

export interface CompiledItem {
  franchise: Franchise;
  draft: AssetDraft;
  /** True for news formats (something happened); false for evergreen spotlights. */
  newsworthy: boolean;
  /** For personalisation filters: the listing this item is about, if any. */
  cycleId?: string;
}

export interface EditionSection {
  id: string;
  heading: string;
  /** Slugs of the newsroom items in this section. Empty = nothing to report here today (stated, not hidden). */
  slugs: string[];
}

export interface CompiledEdition {
  date: string;
  draft: AssetDraft;
  items: CompiledItem[];
  sections: EditionSection[];
  /** True when nothing was newly verified, nothing changed and nothing closes soon. A healthy day can be a no-news day. */
  noNews: boolean;
  counts: { scanned: number; newlyVerified: number; changed: number; closingSoon: number; open: number };
}

/**
 * Public section headings. The word "Verified" is not used on public surfaces (src/lib/trust-glossary.ts, tested by r0-glossary):
 * Providia says what it checked and when. Internal ids keep their names (new_opportunity, verified_change).
 */
export const SECTION_HEADING = {
  newChecked: "Newly checked",
  newFunding: "New funding",
  internships: "Internships and fellowships",
  closing: "Closing soon",
  changes: "Recorded changes",
} as const;
export const NEWS_SECTION_HEADINGS: string[] = Object.values(SECTION_HEADING);

export const WINDOWS = { newDays: 7, changeDays: 14, closingDays: 14, minDaysForSpotlight: 3, maxNew: 10, maxChanges: 10, maxClosing: 15 } as const;
