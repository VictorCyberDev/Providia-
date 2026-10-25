/**
 * Career Launch domain (M16 / M29). Pure data and functions, no framework imports.
 *
 * Seven things that are deliberately kept apart, each with its own result and its own reasons:
 *   lifecycle      is the opportunity open at all (never open when expired or unverified)
 *   eligibility    hard requirements against the learner's profile (tri-state, unknown preserved)  -> match.ts
 *   qualification  skill requirements against the learner's evidence levels (career domain)       -> match.ts
 *   demonstrated   which required skills the learner has actually shown (demonstrated or better)   -> match.ts
 *   preferences    what the learner said they want (never gates anything)                          -> match.ts
 *   readiness      the application documents already in hand (M7 readiness)                        -> match.ts
 *   priority       when to look at it (M7 priority; deadline and verification, never payment)     -> match.ts
 *
 * Nothing here outputs a probability of being hired, shortlisted or selected, and nothing here invents a fact:
 * every requirement is KNOWN (stated by the official source) or UNKNOWN.
 */
import type { Level as EvidenceLevel } from "../career/types";

/** A fact the official source either states (known) or does not (unknown). Unknown is never defaulted. */
export type Known<T> = { state: "known"; value: T } | { state: "unknown" };
export const UNKNOWN: { state: "unknown" } = { state: "unknown" };
export const known = <T>(value: T): Known<T> => ({ state: "known", value });
export const isKnown = <T>(k: Known<T> | undefined): k is { state: "known"; value: T } => k?.state === "known";

/** Kinds Providia treats as career launch opportunities. Jobs are accepted only where the model can say more than a listing does. */
export const LAUNCH_KINDS = ["internship", "apprenticeship", "traineeship", "graduate_programme", "research_opportunity", "fellowship", "grant", "accelerator", "job"] as const;
export type LaunchKind = (typeof LAUNCH_KINDS)[number];
export const isLaunchKind = (k: string): k is LaunchKind => (LAUNCH_KINDS as readonly string[]).includes(k);

export const KIND_LABEL: Record<LaunchKind, string> = {
  internship: "Internship",
  apprenticeship: "Apprenticeship",
  traineeship: "Traineeship",
  graduate_programme: "Graduate programme",
  research_opportunity: "Research placement",
  fellowship: "Fellowship",
  grant: "Grant",
  accelerator: "Accelerator",
  job: "Job",
};

/* ---------------- the career requirement block ---------------- */

export type SkillStrength = "hard" | "preferred";
export type RequiredLevel = Exclude<EvidenceLevel, "unknown">;

/** One skill the opportunity asks for: a registry skill id, the level asked for, and whether it is a must-have. */
export interface SkillRequirement {
  skill: string;
  level: RequiredLevel;
  strength: SkillStrength;
}

export type StudyLevel = "secondary" | "undergraduate" | "postgraduate";
export type WorkMode = "on_site" | "hybrid" | "remote";
export const LANGUAGE_LEVELS = ["basic", "conversational", "professional", "fluent", "native"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];

export interface WorkAuthorizationReq {
  /** restricted: the applicant must already hold the right to work in one of `countries`. */
  mode: "unrestricted" | "restricted" | "sponsorship_offered";
  countries: string[];
}
export interface LocationReq {
  /**
   * in_person: the work is done at the stated place, and the source does not say whether that is fully on-site or hybrid
   * (a physical job location with no remote marker). Never upgraded to on_site or hybrid without the source saying so.
   */
  mode: WorkMode | "in_person";
  /** Countries (ISO alpha-2) the work is done in; for remote, the countries the employer accepts. Empty = none stated. */
  countries: string[];
  place?: string;
}
export interface LanguageReq {
  language: string;
  level?: LanguageLevel;
}
export interface DegreeReq {
  minLevel: "none" | StudyLevel;
  /** completed: the degree must already be held. enrolled_or_completed: being enrolled at that level also qualifies. */
  status: "completed" | "enrolled_or_completed";
}
export interface ExperienceReq {
  minMonths: number;
}
export interface CompensationReq {
  paid: boolean;
  /** The source's own words about pay. Never parsed into a number and never invented. */
  text?: string;
}

export interface CareerRequirements {
  /** Career registry role ids this opportunity relates to (informational; matching uses `skills`). */
  roleIds: string[];
  /** Known and empty = the source says no specific skills; unknown = the source does not say. */
  skills: Known<SkillRequirement[]>;
  workAuthorization: Known<WorkAuthorizationReq>;
  location: Known<LocationReq>;
  languages: Known<LanguageReq[]>;
  degree: Known<DegreeReq>;
  experience: Known<ExperienceReq>;
  compensation: Known<CompensationReq>;
  /** Free text the source used about skills, kept for display and for an editor to map. Never used for matching. */
  statedSkillsText?: string;
}

export const emptyRequirements = (): CareerRequirements => ({
  roleIds: [],
  skills: UNKNOWN,
  workAuthorization: UNKNOWN,
  location: UNKNOWN,
  languages: UNKNOWN,
  degree: UNKNOWN,
  experience: UNKNOWN,
  compensation: UNKNOWN,
});

/* ---------------- learner side ---------------- */

/** Facts about the learner that the opportunity's hard requirements are checked against. Null = the learner has not said. */
export interface LaunchFacts {
  /** Countries where the learner holds the right to work. null = not said; [] = said none. */
  rightToWork: string[] | null;
  languages: Array<{ language: string; level?: LanguageLevel }> | null;
  experienceMonths: number | null;
  /** The highest degree already completed. */
  completedDegree: "none" | StudyLevel | null;
  willingToRelocate: boolean | null;
}
export interface LaunchPrefs {
  workModes: WorkMode[] | null;
  paidOnly: boolean | null;
}
export const emptyFacts = (): LaunchFacts => ({ rightToWork: null, languages: null, experienceMonths: null, completedDegree: null, willingToRelocate: null });
export const emptyPrefs = (): LaunchPrefs => ({ workModes: null, paidOnly: null });
