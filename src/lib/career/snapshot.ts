import { createHash } from "node:crypto";
import { levelLabel } from "@/domain/career/evidence";
import { levelRank, type ActionKind, type Diagnosis, type Level, type NextAction, type ReadinessLabel } from "@/domain/career/types";

/**
 * Compact career snapshots and the "what changed" delta (pure). A snapshot is derived from the evidence ledger and the framework; it is stored
 * (migration 0046) only so progress over time can be shown without recomputing history. It never replaces the ledger.
 */
export interface SnapshotData {
  goalId: string;
  roleId: string;
  label: ReadinessLabel;
  coverage: number;
  metCount: number;
  gapCount: number;
  /** Requirements with no evidence at all. */
  unknownCount: number;
  nbaKind: ActionKind;
  nbaSkill: string | null;
  /** Level of every requirement skill of the role at the time. */
  levels: Record<string, Level>;
  frameworkVersion: string;
}

export interface SnapshotRow extends SnapshotData {
  id: string;
  computedAt: string;
  stateHash: string;
}

export function buildSnapshot(goalId: string, diagnosis: Diagnosis, primary: NextAction): SnapshotData {
  return {
    goalId,
    roleId: diagnosis.roleId,
    label: diagnosis.label,
    coverage: diagnosis.coverage,
    metCount: diagnosis.met.length,
    gapCount: diagnosis.gaps.length,
    unknownCount: diagnosis.requirements.filter((r) => r.status === "no_evidence").length,
    nbaKind: primary.kind,
    nbaSkill: primary.skill,
    levels: Object.fromEntries(diagnosis.requirements.map((r) => [r.skill, r.level])),
    frameworkVersion: diagnosis.framework.version,
  };
}

/** Stable hash of the state fields (not the id or time). Two identical states hash the same, so an unchanged state is never stored twice. */
export function stateHash(s: SnapshotData): string {
  const levels = Object.keys(s.levels).sort().map((k) => [k, s.levels[k]]);
  return createHash("sha256").update(JSON.stringify([s.goalId, s.roleId, s.label, s.coverage, s.metCount, s.gapCount, s.unknownCount, s.nbaKind, s.nbaSkill, s.frameworkVersion, levels])).digest("hex");
}

export interface SkillMove {
  skill: string;
  name: string;
  from: Level;
  to: Level;
  fromLabel: string;
  toLabel: string;
}

export interface CareerDelta {
  /** True when there is no earlier snapshot to compare with. */
  first: boolean;
  /** The two snapshots were for different roles or goals, so skill comparisons are not meaningful. */
  differentGoal: boolean;
  label: { from: ReadinessLabel; to: ReadinessLabel } | null;
  coverage: { from: number; to: number; change: number } | null;
  skillsUp: SkillMove[];
  skillsDown: SkillMove[];
  nextAction: { from: { kind: ActionKind; skill: string | null }; to: { kind: ActionKind; skill: string | null } } | null;
  metChange: number;
  /** Plain-language lines for the UI, in order of importance. Empty when nothing changed. */
  summary: string[];
  changedAt: string | null;
}

type Comparable = Pick<SnapshotData, "goalId" | "roleId" | "label" | "coverage" | "metCount" | "nbaKind" | "nbaSkill" | "levels">;

/** What changed from `prev` to `next`. `skillName` resolves names; unknown ids fall back to the id. */
export function snapshotDelta(prev: Comparable | null, next: Comparable & { computedAt?: string }, skillName: (id: string) => string = (s) => s): CareerDelta {
  const base: CareerDelta = { first: false, differentGoal: false, label: null, coverage: null, skillsUp: [], skillsDown: [], nextAction: null, metChange: 0, summary: [], changedAt: next.computedAt ?? null };
  if (!prev) return { ...base, first: true, summary: [`First snapshot: ${next.label}, ${next.coverage}% requirement coverage.`] };
  if (prev.goalId !== next.goalId || prev.roleId !== next.roleId) return { ...base, differentGoal: true, summary: ["Your primary goal changed, so there is nothing to compare against yet."] };

  const out: CareerDelta = { ...base };
  if (prev.label !== next.label) out.label = { from: prev.label, to: next.label };
  if (prev.coverage !== next.coverage) out.coverage = { from: prev.coverage, to: next.coverage, change: next.coverage - prev.coverage };
  out.metChange = next.metCount - prev.metCount;
  for (const skill of Object.keys(next.levels).sort()) {
    const from = prev.levels[skill] ?? "unknown";
    const to = next.levels[skill]!;
    if (from === to) continue;
    const move: SkillMove = { skill, name: skillName(skill), from, to, fromLabel: levelLabel(from), toLabel: levelLabel(to) };
    (levelRank(to) > levelRank(from) ? out.skillsUp : out.skillsDown).push(move);
  }
  if (prev.nbaKind !== next.nbaKind || prev.nbaSkill !== next.nbaSkill) out.nextAction = { from: { kind: prev.nbaKind, skill: prev.nbaSkill }, to: { kind: next.nbaKind, skill: next.nbaSkill } };

  if (out.label) out.summary.push(`Readiness label moved from ${out.label.from} to ${out.label.to}.`);
  if (out.coverage) out.summary.push(`Requirement coverage ${out.coverage.change > 0 ? "rose" : "fell"} from ${out.coverage.from}% to ${out.coverage.to}%.`);
  for (const m of out.skillsUp) out.summary.push(`${m.name}: ${m.fromLabel} to ${m.toLabel}.`);
  for (const m of out.skillsDown) out.summary.push(`${m.name}: ${m.fromLabel} to ${m.toLabel} (the role's requirements or the framework changed, because evidence is never removed).`);
  if (out.metChange !== 0) out.summary.push(`${Math.abs(out.metChange)} requirement${Math.abs(out.metChange) === 1 ? "" : "s"} ${out.metChange > 0 ? "newly met" : "no longer met"}.`);
  if (out.nextAction) out.summary.push(`Next best action changed${out.nextAction.to.skill ? ` to focus on ${skillName(out.nextAction.to.skill)}` : ""}.`);
  return out;
}
