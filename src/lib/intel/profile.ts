import type { Level, OpportunityType } from "@/data/types";
import type { CvDoc, Profile, ProfileConstraints } from "@/lib/store";

/**
 * The slice of a student's data the intelligence layer may use. Built from the existing profile (and CV builder),
 * respecting "Personalise my matches": when it's off, only country and level are used.
 */
export interface IntelProfile {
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
    country: p.country || "",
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
