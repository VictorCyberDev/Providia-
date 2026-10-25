import type { EvidenceKind, Level, ReadinessLabel, RequirementStatus } from "@/domain/career/types";
import type { ActionKind } from "@/domain/career/types";

/** Fixed, honest wording shared by the pages, the API and the tests. No marketing claims. */
export const READINESS_DISCLAIMER =
  "Readiness is how far your recorded evidence goes against what this role asks for. It is not a hiring probability, a salary estimate or a promise about any employer. Different employers ask for different things.";

export const COVERAGE_MEANING =
  "Requirement coverage is the weighted share of this role's requirements that your evidence already reaches (core counts 3, important 2, supporting 1, with partial credit for progress). It measures evidence against a framework Providia authored. It does not predict whether you would be hired.";

export const UNKNOWN_MEANING = "Unknown means nothing is recorded yet. It is not a judgement that you lack the skill: you may have it and simply have no evidence here.";

export const FRAMEWORK_HONESTY = "The skills and role requirements are authored by Providia from professional practice. They are not taken from employer job postings, salaries or hiring data.";

/** What each kind of evidence proves, and what it does not. Shown beside every record so no evidence is silently ignored or overrated. */
export const KIND_PROOF: Record<EvidenceKind, { label: string; proves: string }> = {
  self_declared: { label: "Your claim", proves: "That you say you know this skill. Nobody has checked it, so it reaches Claimed and no further." },
  lesson_completed: { label: "Lesson completed", proves: "That you finished lessons that teach this skill. It shows you were taught it, not that you can do it." },
  exercise_completed: { label: "Exercise completed", proves: "That you completed checked practice for this skill. It shows practice, not mastery." },
  assessment_passed: { label: "Assessment passed", proves: "That you passed an assessment scored on our server. It shows you know it under test conditions." },
  project_accepted: { label: "Project accepted", proves: "That a project you made was accepted against a published rubric. It shows you can apply the skill to real work." },
  simulation_passed: { label: "Simulation passed", proves: "That you completed a work simulation judged against a published rubric. It shows you can do the task in a realistic setting." },
  external_validated: { label: "Externally validated", proves: "That an external credential or a reviewer vouched for it. This is the strongest level." },
};

export const AUTHORITY_LABEL: Record<string, string> = { learner: "You", system: "Providia (scored on our server)", rubric: "Published rubric", reviewer: "A reviewer", external: "An external body" };

export const LEVEL_MEANING: Record<Level, string> = {
  unknown: "Nothing recorded",
  exposed: "You have claimed it; nobody has checked",
  learning: "Lessons completed",
  practised: "Checked practice completed",
  assessed: "Passed a scored assessment",
  demonstrated: "Work accepted against a rubric",
  validated: "Validated externally or by a reviewer",
};

export const LABEL_MEANING: Record<ReadinessLabel, string> = {
  Ready: "Every core and important requirement is met by valid evidence.",
  Building: "You have started on every core skill, and more evidence is needed.",
  "Needs Evidence": "At least one core skill is only claimed. A claim becomes evidence through an assessment or accepted work.",
  "Missing Skill": "At least one core skill has no evidence yet.",
};

export const STATUS_LABEL: Record<RequirementStatus, string> = { met: "Met", building: "Building", needs_evidence: "Claimed only", no_evidence: "No evidence" };

export const GAP_KIND_COPY: Record<"unknown" | "weak" | "learning" | "proof", { title: string; blurb: string }> = {
  unknown: { title: "Unknown", blurb: "Nothing is recorded for this skill yet." },
  weak: { title: "Claimed, not evidenced", blurb: "You have claimed this skill, but no assessment or accepted work backs it." },
  learning: { title: "Learning gap", blurb: "You have started, and have not yet reached assessed evidence." },
  proof: { title: "Proof gap", blurb: "You have passed an assessment, and the role expects accepted real work." },
};

export const ACTION_LABEL: Record<ActionKind, string> = {
  learn: "Learn",
  continue: "Continue learning",
  assess: "Take the assessment",
  build_proof: "Build proof",
  verify_claim: "Verify your claim",
  no_course: "No course yet",
  apply: "Apply",
};

export const OPPORTUNITY_DISCLAIMER = "These are related by field only. Nothing here says you are eligible for, or a good fit for, any opportunity. Open one to check its real eligibility.";
