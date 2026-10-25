import { LEVELS, levelRank, type EvidenceAuthority, type EvidenceKind, type EvidenceRecord, type Level } from "./types";

/**
 * Which level each kind of evidence can establish, and who is allowed to vouch for it.
 * A learner's own claim reaches only "exposed". Course activity reaches at most "practised".
 * "assessed" needs a server-scored assessment; "demonstrated" needs an artifact judged against a rubric;
 * "validated" needs an external or reviewer authority.
 */
export const KIND_LEVEL: Record<EvidenceKind, Level> = {
  self_declared: "exposed",
  lesson_completed: "learning",
  exercise_completed: "practised",
  assessment_passed: "assessed",
  project_accepted: "demonstrated",
  simulation_passed: "demonstrated",
  external_validated: "validated",
};

export const ALLOWED_AUTHORITY: Record<EvidenceKind, EvidenceAuthority[]> = {
  self_declared: ["learner"],
  lesson_completed: ["system"],
  exercise_completed: ["system"],
  assessment_passed: ["system"],
  project_accepted: ["rubric", "reviewer"],
  simulation_passed: ["rubric", "reviewer"],
  external_validated: ["external", "reviewer"],
};

export const isValidRecord = (r: EvidenceRecord) => ALLOWED_AUTHORITY[r.kind]?.includes(r.authority) === true && Number.isFinite(Date.parse(r.at));

export interface SkillState {
  skill: string;
  level: Level;
  kinds: EvidenceKind[];
  /** True when the only valid evidence is the learner's own claim. */
  selfDeclaredOnly: boolean;
  ignored: string[];
}

/** The strongest level the VALID evidence for one skill supports. Invalid records never count and are reported. */
export function skillState(skill: string, records: EvidenceRecord[]): SkillState {
  const mine = records.filter((r) => r.skill === skill);
  const valid = mine.filter(isValidRecord);
  const ignored = mine.filter((r) => !isValidRecord(r)).map((r) => r.id);
  let level: Level = "unknown";
  for (const r of valid) if (levelRank(KIND_LEVEL[r.kind]) > levelRank(level)) level = KIND_LEVEL[r.kind];
  const kinds = [...new Set(valid.map((r) => r.kind))];
  return { skill, level, kinds, selfDeclaredOnly: kinds.length > 0 && kinds.every((k) => k === "self_declared"), ignored };
}

export const levelLabel = (l: Level): string => ({ unknown: "No evidence", exposed: "Claimed", learning: "Learning", practised: "Practised", assessed: "Assessed", demonstrated: "Demonstrated", validated: "Validated" })[l];

export { LEVELS };
