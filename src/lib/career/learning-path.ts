import { skillState } from "@/domain/career/evidence";
import { levelRank, type EvidenceRecord, type Importance, type Level, type Role } from "@/domain/career/types";
import type { LearningPath } from "@/domain/learn/path";
import type { CareerCourse } from "./offers";

/**
 * The recommended learning path for a role and how much of it the learner's evidence already covers (pure).
 *
 * "Done" here is about SKILLS, not about course completion records: a step counts as covered when every skill its course teaches has reached
 * the level that course can establish (capped at "assessed", the level its own assessment gives). Course completion and certificates belong to
 * Learn; this view only says what the evidence ledger already covers, so a learner is not sent back through material they have evidenced.
 */
export type StepStatus = "done" | "in_progress" | "not_started" | "unavailable";

export interface PathStepView {
  index: number;
  course: string;
  title: string | null;
  optional: boolean;
  milestone: string | null;
  status: StepStatus;
  skills: Array<{ skill: string; level: Level; needed: Level }>;
  estimatedHours: number | null;
}

export interface PathView {
  id: string;
  title: string;
  summary: string;
  proofGenerated: string[];
  steps: PathStepView[];
  requiredTotal: number;
  requiredDone: number;
  requiredRemaining: number;
  /** Steps whose course is not published yet, so they cannot be taken. */
  unavailable: number;
  /** The first course the learner can take now: not covered, published, required before optional. Null when nothing is left or nothing is available. */
  nextCourse: string | null;
  complete: boolean;
  /** Other paths also mapped to this role, so the learner knows the choice was made. */
  alsoMapped: Array<{ id: string; title: string }>;
}

const WEIGHT: Record<Importance, number> = { core: 3, important: 2, supporting: 1 };

/** The path for a role: among paths whose `roles` include it, the one whose skillsGained cover the most role requirement weight. Ties go to the shorter path, then the id. */
export function pickPath(paths: LearningPath[], role: Role): { chosen: LearningPath | null; others: LearningPath[] } {
  const mapped = paths.filter((p) => p.roles.includes(role.id));
  if (!mapped.length) return { chosen: null, others: [] };
  const weight = (p: LearningPath) => role.requirements.reduce((s, q) => s + (p.skillsGained.includes(q.skill) ? WEIGHT[q.importance] : 0), 0);
  const ranked = [...mapped].sort((a, b) => weight(b) - weight(a) || a.steps.length - b.steps.length || a.id.localeCompare(b.id));
  return { chosen: ranked[0]!, others: ranked.slice(1) };
}

const cap = (l: Level): Level => (levelRank(l) > levelRank("assessed") ? "assessed" : l);

export function stepStatus(course: CareerCourse | undefined, evidence: EvidenceRecord[]): { status: StepStatus; skills: PathStepView["skills"] } {
  if (!course || !course.published) return { status: "unavailable", skills: [] };
  const skills = course.skills.map((s) => ({ skill: s.skill, level: skillState(s.skill, evidence).level, needed: cap(s.upTo) }));
  if (skills.every((s) => levelRank(s.level) >= levelRank(s.needed))) return { status: "done", skills };
  if (skills.some((s) => levelRank(s.level) >= levelRank("learning"))) return { status: "in_progress", skills };
  return { status: "not_started", skills };
}

export function learningPathFor(paths: LearningPath[], role: Role, offers: CareerCourse[], evidence: EvidenceRecord[]): PathView | null {
  const { chosen, others } = pickPath(paths, role);
  if (!chosen) return null;
  const bySlug = new Map(offers.map((c) => [c.slug, c]));
  const steps: PathStepView[] = chosen.steps.map((s, i) => {
    const course = bySlug.get(s.course);
    const { status, skills } = stepStatus(course, evidence);
    return { index: i + 1, course: s.course, title: course?.title ?? null, optional: s.optional === true, milestone: s.milestone ?? null, status, skills, estimatedHours: course?.estimatedHours ?? null };
  });
  const required = steps.filter((s) => !s.optional);
  const requiredDone = required.filter((s) => s.status === "done").length;
  const open = (s: PathStepView) => s.status === "in_progress" || s.status === "not_started";
  const next = steps.find((s) => !s.optional && open(s)) ?? steps.find((s) => s.optional && open(s) && required.every((r) => r.status === "done" || r.status === "unavailable")) ?? null;
  return {
    id: chosen.id,
    title: chosen.title,
    summary: chosen.summary,
    proofGenerated: chosen.proofGenerated,
    steps,
    requiredTotal: required.length,
    requiredDone,
    requiredRemaining: required.length - requiredDone,
    unavailable: steps.filter((s) => s.status === "unavailable").length,
    nextCourse: next?.course ?? null,
    complete: required.length > 0 && requiredDone === required.length,
    alsoMapped: others.map((p) => ({ id: p.id, title: p.title })),
  };
}
