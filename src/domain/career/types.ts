/**
 * Career Intelligence domain (M13). Pure data and functions, no framework imports, so every rule is unit-tested.
 *
 * Concepts that are deliberately kept apart:
 *   evidence       what a learner has actually done (records, each with an authority)
 *   level          the strongest level the valid evidence supports for one skill
 *   requirement    what a role asks of a skill (importance and target level)
 *   readiness      how the requirements stand against the levels (explained, never a hiring probability)
 */

/** Ordered evidence levels. A higher level needs stronger evidence, never just more clicks. */
export const LEVELS = ["unknown", "exposed", "learning", "practised", "assessed", "demonstrated", "validated"] as const;
export type Level = (typeof LEVELS)[number];
export const levelRank = (l: Level) => LEVELS.indexOf(l);

export type EvidenceKind =
  | "self_declared" // the learner says they know it
  | "lesson_completed" // finished lessons that teach it
  | "exercise_completed" // completed graded or checked practice for it
  | "assessment_passed" // passed a server-scored assessment covering it
  | "project_accepted" // a project artifact was accepted against a rubric
  | "simulation_passed" // a work simulation was passed against a rubric
  | "external_validated"; // an external credential or reviewer validated it

/** Who vouches for a record. The learner can vouch only for a self-declaration. */
export type EvidenceAuthority = "learner" | "system" | "rubric" | "reviewer" | "external";

export interface EvidenceRecord {
  id: string;
  skill: string;
  kind: EvidenceKind;
  authority: EvidenceAuthority;
  /** ISO timestamp the evidence was established. */
  at: string;
  /** Where it came from, e.g. a course slug and version. */
  sourceRef?: string;
}

export type Importance = "core" | "important" | "supporting";

export interface Skill {
  id: string;
  name: string;
  summary: string;
  competency: string;
  /** Skills that should be reasonably practised before this one is taught or expected. */
  prerequisites: string[];
  related: string[];
}

export interface Competency {
  id: string;
  name: string;
  summary: string;
}

export interface RoleRequirement {
  skill: string;
  importance: Importance;
  /** The level the role expects before a learner counts as meeting it. */
  target: Level;
  /** What the role does with this skill, in one sentence, so the requirement is explainable. */
  why: string;
}

export interface Role {
  id: string;
  name: string;
  family: string;
  summary: string;
  requirements: RoleRequirement[];
}

export interface FrameworkInfo {
  vertical: string;
  version: string;
  /** How the framework was made. Stated openly: it is an authored framework, not labour-market data. */
  basis: string;
  reviewedOn: string;
}

export interface CareerFramework {
  info: FrameworkInfo;
  competencies: Competency[];
  skills: Skill[];
  roles: Role[];
}

export type RequirementStatus = "met" | "building" | "needs_evidence" | "no_evidence";
export type ReadinessLabel = "Ready" | "Building" | "Needs Evidence" | "Missing Skill";

export interface RequirementResult {
  skill: string;
  skillName: string;
  importance: Importance;
  target: Level;
  level: Level;
  status: RequirementStatus;
  /** Plain-language reason this requirement has this status. */
  reason: string;
  evidenceKinds: EvidenceKind[];
  /** Evidence records that were ignored because their authority cannot vouch for that kind. */
  ignoredRecords: string[];
}

export interface Diagnosis {
  roleId: string;
  roleName: string;
  label: ReadinessLabel;
  /** Weighted share of requirement weight already met, 0-100. Requirement coverage, not a chance of being hired. */
  coverage: number;
  requirements: RequirementResult[];
  met: string[];
  gaps: string[];
  /** Why the label is what it is, in order of importance. */
  explanation: string[];
  framework: FrameworkInfo;
}

export type ActionKind = "learn" | "continue" | "assess" | "build_proof" | "verify_claim" | "no_course" | "apply";

export interface NextAction {
  kind: ActionKind;
  skill: string | null;
  courseSlug: string | null;
  title: string;
  /** Why this action, why now: deterministic reasons drawn from the diagnosis and graph. */
  because: string[];
}

export interface CourseOffer {
  slug: string;
  title: string;
  published: boolean;
  /** Skills it teaches and the highest level its own assessment/project can establish. */
  skills: Array<{ skill: string; upTo: Level }>;
  hasAssessment: boolean;
  hasProject: boolean;
  hasSimulation: boolean;
}
