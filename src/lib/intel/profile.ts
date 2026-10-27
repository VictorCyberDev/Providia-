import type { Level, OpportunityType } from "@/data/types";
import { applicantCountriesOf, studyCountryOf } from "@/domain/localization/profile";
import type { CvDoc, Profile, ProfileConstraints } from "@/lib/store";

/**
 * The slice of profile data the intelligence layer may use.
 * Applicant-country facts are explicit citizenship/residence values; study country is separate.
 *
 * `country` plus the optional new fields are temporary compatibility for legacy internal fixtures.
 * Production `intelProfileOf()` always supplies applicantCountries/studyCountry and intentionally
 * emits an empty legacy country: study country, citizenship, residence, IP and locale must not
 * silently become current physical/work location.
 */
export interface IntelProfile {
  applicantCountries?: string[];
  studyCountry?: string;
  /** @deprecated Legacy internal compatibility only. Production profiles emit "". */
  country: string;
  level: Level | "";
  fields: string[];
  course: string;
  cgpa: { value: number; scale: number } | null;
  goals: OpportunityType[];
  constraints: ProfileConstraints;
}

export function intelProfileOf(p: Profile, personalise: boolean): IntelProfile {
  return {
    applicantCountries: applicantCountriesOf(p),
    studyCountry: studyCountryOf(p) ?? "",
    country: "",
    level: p.level || "",
    fields: personalise ? (p.fields ?? []) : [],
    course: personalise ? p.course || "" : "",
    cgpa: personalise ? p.cgpa : null,
    goals: personalise ? (p.goals ?? []) : [],
    constraints: personalise ? (p.constraints ?? {}) : {},
  };
}

/** What the CV builder holds, as evidence counts (never its contents). */
export function cvEvidence(cv: CvDoc | undefined) {
  const roles = (cv?.roles ?? []).filter((r) => r.role.trim() || r.org.trim());
  return {
    exists: Boolean(cv?.name.trim()) && (roles.length > 0 || (cv?.education.length ?? 0) > 0),
    roles: roles.length,
    rolesWithBullets: roles.filter((r) => r.bullets.some((b) => b.trim())).length,
    hasSkills: Boolean(cv?.skills.trim()),
    hasAwards: Boolean(cv?.awards.trim()),
  };
}
