import type { EvidenceKind, EvidenceRecord } from "@/domain/career/types";
import { isValidRecord } from "@/domain/career/evidence";

/**
 * Explicit, non-collapsing evidence states per skill. A skill is never "true"/"false": it has a SET of states,
 * each justified by valid ledger evidence. Having a stronger state never erases or implies a weaker one, and
 * course completion is never assessment.
 */
export const STATE_ORDER = ["self-declared", "course-completed", "assessed", "project-demonstrated", "simulation-demonstrated", "independently-validated"] as const;
export type EvidenceState = (typeof STATE_ORDER)[number];

export const STATE_LABEL: Record<EvidenceState, string> = {
  "self-declared": "Self-declared",
  "course-completed": "Course completed",
  assessed: "Assessed",
  "project-demonstrated": "Project demonstrated",
  "simulation-demonstrated": "Simulation demonstrated",
  "independently-validated": "Independently validated",
};

export const STATE_MEANS: Record<EvidenceState, string> = {
  "self-declared": "You said you have this skill. Nobody checked.",
  "course-completed": "You finished learning activity for it. Completion is not mastery.",
  assessed: "You passed a server-scored assessment.",
  "project-demonstrated": "A project artifact was accepted against a rubric.",
  "simulation-demonstrated": "A work simulation was passed against a rubric.",
  "independently-validated": "An external credential or a human reviewer validated it.",
};

const KIND_TO_STATE: Record<EvidenceKind, EvidenceState> = {
  self_declared: "self-declared",
  lesson_completed: "course-completed",
  exercise_completed: "course-completed",
  assessment_passed: "assessed",
  project_accepted: "project-demonstrated",
  simulation_passed: "simulation-demonstrated",
  external_validated: "independently-validated",
};

export interface SkillEvidenceStates {
  skill: string;
  states: EvidenceState[];
  /** The most demanding state present, or null when there is no valid evidence at all (unknown, not "no"). */
  strongest: EvidenceState | null;
}

export function evidenceStates(records: EvidenceRecord[]): SkillEvidenceStates[] {
  const by = new Map<string, Set<EvidenceState>>();
  for (const r of records) {
    if (!isValidRecord(r)) continue;
    (by.get(r.skill) ?? by.set(r.skill, new Set()).get(r.skill)!).add(KIND_TO_STATE[r.kind]);
  }
  return [...by.entries()]
    .map(([skill, set]) => {
      const states = STATE_ORDER.filter((s) => set.has(s));
      return { skill, states, strongest: states.length ? states[states.length - 1] : null };
    })
    .sort((a, b) => a.skill.localeCompare(b.skill));
}

export const statesForSkill = (records: EvidenceRecord[], skill: string): SkillEvidenceStates => evidenceStates(records.filter((r) => r.skill === skill))[0] ?? { skill, states: [], strongest: null };
