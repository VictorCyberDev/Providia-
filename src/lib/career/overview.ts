import { isValidRecord, levelLabel, skillState } from "@/domain/career/evidence";
import { prerequisiteChain } from "@/domain/career/graph";
import { diagnose, nextBestAction } from "@/domain/career/diagnosis";
import type { Registry } from "@/domain/career/registry";
import { levelRank, type ActionKind, type Diagnosis, type EvidenceRecord, type FrameworkInfo, type Importance, type Level, type NextAction, type ReadinessLabel, type RequirementResult, type RequirementStatus } from "@/domain/career/types";
import type { CareerContent } from "./catalog-server";
import { COVERAGE_MEANING, FRAMEWORK_HONESTY, KIND_PROOF, LABEL_MEANING, READINESS_DISCLAIMER, UNKNOWN_MEANING, ACTION_LABEL } from "./copy";
import { careerRegistry, findRole, SCHOOL_NAMES } from "./framework";
import { primaryOf, type CareerGoal } from "./goals";
import { coursesForSkill, proofTasksForSkill, type CareerCourse, type ProofTask } from "./offers";
import { learningPathFor, type PathView } from "./learning-path";
import type { OpportunityLinkResult, RoleLinkInput } from "./opportunity-link";
import { buildSnapshot, snapshotDelta, stateHash, type CareerDelta, type SnapshotRow } from "./snapshot";

/**
 * The Career Intelligence view model (pure). Everything the page and GET /api/career/overview show comes from here, from four inputs:
 * the learner's goals, the evidence ledger, authored content and stored snapshots. It runs the deterministic domain rules
 * (diagnose, nextBestAction) and only arranges their output, so a rule is never reimplemented here and nothing is estimated by a model.
 */
export interface GapCourse {
  slug: string;
  title: string;
  href: string;
  /** The highest level this course can establish for the skill. */
  upTo: Level;
  upToLabel: string;
  level: CareerCourse["level"];
  estimatedHours: number;
  hasAssessment: boolean;
  hasProject: boolean;
  hasSimulation: boolean;
}

export interface GapProof {
  kind: ProofTask["kind"];
  id: string;
  title: string;
  href: string;
  effort: string;
  upTo: Level;
  upToLabel: string;
}

export type GapKind = "unknown" | "weak" | "learning" | "proof";

export interface GapView {
  /** 1 is the highest impact. */
  rank: number;
  skill: string;
  skillName: string;
  competency: string;
  importance: Importance;
  target: Level;
  targetLabel: string;
  level: Level;
  levelLabel: string;
  status: RequirementStatus;
  kind: GapKind;
  /** Why this requirement has this status, from the diagnosis. */
  reason: string;
  /** What the role does with the skill, from the framework. */
  whyRole: string;
  /** Why it is ranked here. */
  impact: string;
  prerequisitesUnmet: Array<{ skill: string; name: string; levelLabel: string }>;
  courses: GapCourse[];
  proofTasks: GapProof[];
  noCourse: boolean;
  /** Present only for a claimed-but-unevidenced skill: what would verify it. */
  verifyWith: string[] | null;
  canDeclare: boolean;
}

export interface ActionView extends NextAction {
  label: string;
  skillName: string | null;
  courseTitle: string | null;
  href: string | null;
  alternatives: GapProof[];
}

export interface EvidenceItemView {
  id: string;
  kind: string;
  kindLabel: string;
  proves: string;
  authority: string;
  at: string;
  sourceRef: string | null;
  /** False when the recorder had no authority to vouch for this kind of evidence. It is shown, but it does not raise any level. */
  counted: boolean;
}

export interface EvidenceSkillView {
  skill: string;
  skillName: string;
  level: Level;
  levelLabel: string;
  target: Level;
  status: RequirementStatus;
  claimedOnly: boolean;
  records: EvidenceItemView[];
  ignoredCount: number;
}

export interface CompetencyView {
  id: string;
  name: string;
  skills: Array<{ skill: string; name: string; level: Level; levelLabel: string; target: Level; targetLabel: string; importance: Importance; status: RequirementStatus; claimedOnly: boolean }>;
}

export interface GoalView {
  id: string;
  roleId: string;
  roleName: string | null;
  family: string | null;
  vertical: string | null;
  isPrimary: boolean;
  /** False when the role is no longer in the framework. Such a goal is kept, shown and never diagnosed. */
  known: boolean;
  seniority: CareerGoal["seniority"];
  geography: string | null;
  horizonMonths: number | null;
  workStyle: string | null;
  constraints: string | null;
}

export interface Counts {
  total: number;
  met: number;
  unknown: number;
  weak: number;
  learning: number;
  proof: number;
}

export interface PrimaryView {
  goal: GoalView;
  role: { id: string; name: string; family: string; summary: string; vertical: string; schoolName: string };
  framework: FrameworkInfo;
  readiness: { label: ReadinessLabel; labelMeaning: string; coverage: number; coverageMeaning: string; explanation: string[]; counts: Counts; highImpact: GapView[]; disclaimer: string; unknownMeaning: string };
  skillMap: CompetencyView[];
  evidenceMap: EvidenceSkillView[];
  /** Evidence on skills this role does not ask for. Shown so nothing recorded is silently dropped. */
  otherEvidence: Array<{ skill: string; skillName: string; levelLabel: string; kinds: string[] }>;
  gaps: GapView[];
  nextBestAction: { primary: ActionView; queue: ActionView[] };
  path: PathView | null;
  opportunities: OpportunityLinkResult;
  changes: CareerDelta;
  history: Array<{ at: string; label: ReadinessLabel; coverage: number; met: number }>;
}

export interface CareerOverview {
  hasGoal: boolean;
  evidenceCount: number;
  skillsWithEvidence: number;
  goals: GoalView[];
  primary: PrimaryView | null;
  /** Why the first-run guidance applies, if it does. */
  firstRun: "no_goal" | "no_evidence" | null;
  /** The current live snapshot data when there is a primary goal: used to persist history. */
  live: ReturnType<typeof buildSnapshot> | null;
  copy: { readiness: string; coverage: string; unknown: string; framework: string };
}

export interface OverviewInput {
  goals: CareerGoal[];
  evidence: EvidenceRecord[];
  content: CareerContent;
  /** Newest first, any goal. */
  snapshots: SnapshotRow[];
  today: string;
  opportunities: (role: RoleLinkInput) => OpportunityLinkResult;
  registry?: Registry;
}

export function gapKind(r: Pick<RequirementResult, "status" | "level">): GapKind | null {
  if (r.status === "met") return null;
  if (r.status === "no_evidence") return "unknown";
  if (r.status === "needs_evidence") return "weak";
  return levelRank(r.level) < levelRank("assessed") ? "learning" : "proof";
}

const IMPORTANCE_WORD: Record<Importance, string> = { core: "a core requirement", important: "an important requirement", supporting: "a supporting requirement" };

export function goalView(g: CareerGoal, reg: Registry = careerRegistry()): GoalView {
  const role = reg.roles.get(g.roleId);
  return { id: g.id, roleId: g.roleId, roleName: role?.name ?? null, family: role?.family ?? null, vertical: role?.vertical ?? null, isPrimary: g.isPrimary, known: Boolean(role), seniority: g.seniority, geography: g.geography, horizonMonths: g.horizonMonths, workStyle: g.workStyle, constraints: g.constraints };
}

const courseRec = (c: CareerCourse, skill: string): GapCourse => {
  const upTo = c.skills.find((s) => s.skill === skill)!.upTo;
  return { slug: c.slug, title: c.title, href: `/learn/${c.slug}`, upTo, upToLabel: levelLabel(upTo), level: c.level, estimatedHours: c.estimatedHours, hasAssessment: c.hasAssessment, hasProject: c.hasProject, hasSimulation: c.hasSimulation };
};
const proofRec = (t: ProofTask): GapProof => ({ kind: t.kind, id: t.id, title: t.title, href: t.href, effort: t.effort, upTo: t.upTo, upToLabel: levelLabel(t.upTo) });

function impactText(rank: number, r: RequirementResult, kind: GapKind): string {
  const place = rank === 1 ? "the highest-impact gap" : `gap number ${rank} by impact`;
  const base = `${place}: ${IMPORTANCE_WORD[r.importance]} for this role`;
  return kind === "unknown" ? `${base}, and nothing is recorded yet.` : `${base}, currently ${levelLabel(r.level).toLowerCase()} against ${levelLabel(r.target).toLowerCase()}.`;
}

export function actionHref(a: NextAction, proof: ProofTask[]): string | null {
  switch (a.kind) {
    case "learn":
    case "continue":
      return a.courseSlug ? `/learn/${a.courseSlug}` : null;
    case "assess":
    case "verify_claim":
      return a.courseSlug ? `/app/learn/${a.courseSlug}/assessment` : null;
    case "build_proof": {
      const t = a.skill ? proofTasksForSkill(proof, a.skill).find((x) => x.kind !== "assessment") : undefined;
      return t ? t.href : a.courseSlug ? `/learn/${a.courseSlug}` : null;
    }
    case "apply":
      return "/app/explore";
    default:
      return null;
  }
}

export function buildOverview(input: OverviewInput): CareerOverview {
  const reg = input.registry ?? careerRegistry();
  const goals = input.goals.filter((g) => g.archivedAt === null);
  const goalViews = goals.map((g) => goalView(g, reg)).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || (a.roleName ?? a.roleId).localeCompare(b.roleName ?? b.roleId));
  const base = {
    hasGoal: goals.length > 0,
    evidenceCount: input.evidence.length,
    skillsWithEvidence: new Set(input.evidence.map((e) => e.skill)).size,
    goals: goalViews,
    copy: { readiness: READINESS_DISCLAIMER, coverage: COVERAGE_MEANING, unknown: UNKNOWN_MEANING, framework: FRAMEWORK_HONESTY },
  };
  const goal = primaryOf(goals);
  const ref = goal ? findRole(goal.roleId, reg) : null;
  if (!goal || !ref) return { ...base, primary: null, firstRun: goals.length ? null : "no_goal", live: null };

  const { role, framework, vertical } = ref;
  const { offers, proof, paths } = input.content;
  const nameOf = (id: string) => reg.skills.get(id)?.name ?? id;
  const compOf = new Map(framework.skills.map((s) => [s.id, s.competency]));
  const diagnosis = diagnose(framework, role.id, input.evidence);
  const nba = nextBestAction(framework, diagnosis, input.evidence, offers);
  const whyOf = new Map(role.requirements.map((q) => [q.skill, q.why]));
  const reqOf = new Map(diagnosis.requirements.map((r) => [r.skill, r]));

  const gaps: GapView[] = diagnosis.gaps.map((skill, i) => {
    const r = reqOf.get(skill)!;
    const kind = gapKind(r)!;
    const courses = coursesForSkill(offers, skill);
    const tasks = proofTasksForSkill(proof, skill);
    const st = skillState(skill, input.evidence);
    const unmet = prerequisiteChain(framework, skill)
      .map((p) => ({ skill: p, level: skillState(p, input.evidence).level }))
      .filter((p) => levelRank(p.level) < levelRank("practised"))
      .map((p) => ({ skill: p.skill, name: nameOf(p.skill), levelLabel: levelLabel(p.level) }));
    const verify = kind === "weak" ? [...courses.filter((c) => c.hasAssessment).map((c) => `Pass the ${c.title} assessment`), ...tasks.map((t) => `Complete ${t.title} (${t.kind})`)] : null;
    return {
      rank: i + 1,
      skill,
      skillName: r.skillName,
      competency: compOf.get(skill) ?? "",
      importance: r.importance,
      target: r.target,
      targetLabel: levelLabel(r.target),
      level: r.level,
      levelLabel: levelLabel(r.level),
      status: r.status,
      kind,
      reason: r.reason,
      whyRole: whyOf.get(skill) ?? "",
      impact: impactText(i + 1, r, kind),
      prerequisitesUnmet: unmet,
      courses: courses.slice(0, 3).map((c) => courseRec(c, skill)),
      proofTasks: tasks.slice(0, 3).map(proofRec),
      noCourse: courses.length === 0,
      verifyWith: verify === null ? null : verify.length ? verify : ["No assessment or proof task exists yet for this skill, so this claim cannot be verified on Providia yet."],
      canDeclare: st.level === "unknown",
    };
  });

  const counts: Counts = { total: diagnosis.requirements.length, met: diagnosis.met.length, unknown: 0, weak: 0, learning: 0, proof: 0 };
  for (const g of gaps) counts[g.kind]++;

  const toAction = (a: NextAction): ActionView => ({
    ...a,
    label: ACTION_LABEL[a.kind],
    skillName: a.skill ? nameOf(a.skill) : null,
    courseTitle: a.courseSlug ? offers.find((c) => c.slug === a.courseSlug)?.title ?? null : null,
    href: actionHref(a, proof),
    alternatives: a.kind === "no_course" && a.skill ? proofTasksForSkill(proof, a.skill).slice(0, 3).map(proofRec) : [],
  });

  const skillMap = buildSkillMap(diagnosis, framework.competencies, compOf, input.evidence);
  const evidenceMap = diagnosis.requirements.map((r) => evidenceSkill(r, input.evidence, nameOf));
  const roleSkills = new Set(role.requirements.map((q) => q.skill));
  const otherEvidence = [...new Set(input.evidence.map((e) => e.skill))]
    .filter((s) => !roleSkills.has(s))
    .sort()
    .map((s) => {
      const st = skillState(s, input.evidence);
      return { skill: s, skillName: nameOf(s), levelLabel: levelLabel(st.level), kinds: st.kinds.map((k) => KIND_PROOF[k].label) };
    });

  // Snapshots: history for THIS goal, with the live state on top if it is not stored yet.
  const live = buildSnapshot(goal.id, diagnosis, nba.primary);
  const liveHash = stateHash(live);
  const mine = input.snapshots.filter((s) => s.goalId === goal.id);
  const chain: Array<SnapshotRow | (typeof live & { computedAt?: string })> = mine[0]?.stateHash === liveHash ? mine : [{ ...live }, ...mine];
  const changes = snapshotDelta(chain[1] ?? null, chain[0]!, nameOf);
  const history = [...mine].reverse().map((s) => ({ at: s.computedAt, label: s.label, coverage: s.coverage, met: s.metCount }));

  const roleInput: RoleLinkInput = { id: role.id, family: role.family, vertical };
  const primary: PrimaryView = {
    goal: goalView(goal, reg),
    role: { id: role.id, name: role.name, family: role.family, summary: role.summary, vertical, schoolName: SCHOOL_NAMES[vertical] ?? vertical },
    framework: framework.info,
    readiness: { label: diagnosis.label, labelMeaning: LABEL_MEANING[diagnosis.label], coverage: diagnosis.coverage, coverageMeaning: COVERAGE_MEANING, explanation: diagnosis.explanation, counts, highImpact: gaps.filter((g) => g.importance === "core").slice(0, 3), disclaimer: READINESS_DISCLAIMER, unknownMeaning: UNKNOWN_MEANING },
    skillMap,
    evidenceMap,
    otherEvidence,
    gaps,
    nextBestAction: { primary: toAction(nba.primary), queue: nba.queue.map(toAction) },
    path: learningPathFor(paths, role, offers, input.evidence),
    opportunities: input.opportunities(roleInput),
    changes,
    history,
  };
  return { ...base, primary, firstRun: input.evidence.length === 0 ? "no_evidence" : null, live };
}

function claimedOnly(skill: string, evidence: EvidenceRecord[]) {
  return skillState(skill, evidence).selfDeclaredOnly;
}

function buildSkillMap(d: Diagnosis, competencies: Array<{ id: string; name: string }>, compOf: Map<string, string>, evidence: EvidenceRecord[]): CompetencyView[] {
  const out: CompetencyView[] = [];
  for (const c of competencies) {
    const skills = d.requirements
      .filter((r) => compOf.get(r.skill) === c.id)
      .map((r) => ({ skill: r.skill, name: r.skillName, level: r.level, levelLabel: levelLabel(r.level), target: r.target, targetLabel: levelLabel(r.target), importance: r.importance, status: r.status, claimedOnly: claimedOnly(r.skill, evidence) }));
    if (skills.length) out.push({ id: c.id, name: c.name, skills });
  }
  return out;
}

function evidenceSkill(r: RequirementResult, evidence: EvidenceRecord[], nameOf: (id: string) => string): EvidenceSkillView {
  const records = evidence
    .filter((e) => e.skill === r.skill)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map<EvidenceItemView>((e) => ({ id: e.id, kind: e.kind, kindLabel: KIND_PROOF[e.kind].label, proves: KIND_PROOF[e.kind].proves, authority: e.authority, at: e.at, sourceRef: e.sourceRef ?? null, counted: isValidRecord(e) }));
  return { skill: r.skill, skillName: nameOf(r.skill) || r.skillName, level: r.level, levelLabel: levelLabel(r.level), target: r.target, status: r.status, claimedOnly: claimedOnly(r.skill, evidence), records, ignoredCount: r.ignoredRecords.length };
}

export type { ActionKind };
