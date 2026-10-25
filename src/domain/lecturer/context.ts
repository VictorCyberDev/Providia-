import { levelLabel, skillState } from "@/domain/career/evidence";
import { prerequisiteChain } from "@/domain/career/graph";
import { collectRegistry, type Registry } from "@/domain/career/registry";
import { levelRank, type EvidenceRecord } from "@/domain/career/types";
import type { Course } from "@/domain/learn/course";
import type { BuiltContext, ContextSkill, LearnerSummary, LecturerContext } from "./types";

/** Rough token estimate (about 4 characters per token). Used only to keep the context bounded. */
export const estimateTokens = (value: unknown): number => Math.ceil((typeof value === "string" ? value : JSON.stringify(value)).length / 4);

export const DEFAULT_CONTEXT_TOKENS = 2200;

/** Things that are never sent to the model, whatever the mode. Reported on every request. */
export const ALWAYS_EXCLUDED = [
  "learner name, email or any account identifier",
  "documents, CV or Vault content",
  "assessment items, choices and answer keys",
  "project submissions and rubric judgements",
  "raw evidence records (ids, timestamps, source references)",
  "other learners' data",
  "payment or plan details",
];

const WEAK_BELOW = 0.6;
const STRONG_AT_LEAST = 0.85;

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Skills the learner has shown repeated weakness / strength on, from the attempt summary (needs enough attempts to say). */
export function weaknessAndStrength(learner: Pick<LearnerSummary, "attemptSummary">, skills: string[]) {
  const weak: string[] = [];
  const strong: string[] = [];
  for (const a of learner.attemptSummary ?? []) {
    if (!skills.includes(a.skill) || a.total <= 0) continue;
    const r = a.correct / a.total;
    if (a.total >= 3 && r < WEAK_BELOW) weak.push(a.skill);
    else if (a.total >= 4 && r >= STRONG_AT_LEAST) strong.push(a.skill);
  }
  return { weak, strong };
}

export interface BuildContextInput {
  course: Course;
  lessonId: string;
  learner: LearnerSummary;
  goalRoleId?: string | null;
  registry?: Registry;
  maxTokens?: number;
}

/**
 * Builds the bounded, minimised context for one lesson. Returns null when the lesson is not in the course.
 * Only what teaching needs goes in; the rest is listed under `excluded`.
 */
export function buildContext(input: BuildContextInput): BuiltContext | null {
  const { course, lessonId, learner } = input;
  const registry = input.registry ?? collectRegistry();
  const limit = input.maxTokens ?? DEFAULT_CONTEXT_TOKENS;

  const flat = course.modules.flatMap((m) => m.lessons.map((l) => ({ l, module: m })));
  const at = flat.findIndex((x) => x.l.id === lessonId);
  if (at < 0) return null;
  const { l: lesson, module: mod } = flat[at];

  const skillName = (id: string) => registry.skills.get(id)?.name ?? id;
  const courseSkills = course.skills.map((s) => s.skill);
  const frameworkFor = (skill: string) => registry.frameworks.find((f) => f.skills.some((s) => s.id === skill));

  const prereqIds = new Set<string>();
  for (const s of courseSkills) {
    const f = frameworkFor(s);
    if (f) for (const p of prerequisiteChain(f, s)) if (!courseSkills.includes(p)) prereqIds.add(p);
  }

  const goalRole = input.goalRoleId ? registry.roles.get(input.goalRoleId) : undefined;
  const links = goalRole ? goalRole.requirements.filter((q) => courseSkills.includes(q.skill)).map((q) => ({ skill: q.skill, skillName: skillName(q.skill), why: cut(q.why, 200), target: q.target })) : [];

  // Evidence minimisation: only skills this lesson touches are even looked at, and only the derived level leaves this function.
  const relevant = new Set([...courseSkills, ...prereqIds]);
  const evidence: EvidenceRecord[] = learner.evidence.filter((r) => relevant.has(r.skill));
  const toSkill = (id: string): ContextSkill => {
    const st = skillState(id, evidence);
    return { skill: id, name: skillName(id), level: st.level, levelLabel: levelLabel(st.level) };
  };
  const skills = courseSkills.map(toSkill);
  const prerequisiteGaps = [...prereqIds].map(toSkill).filter((s) => levelRank(s.level) < levelRank("learning"));
  const { weak, strong } = weaknessAndStrength(learner, courseSkills);

  const checkpoints = lesson.checkpoint.map((c, index) => {
    const a = learner.checkpointAttempts.find((x) => x.index === index);
    const base = { index, question: c.question, choices: c.choices };
    if (!a || a.selected < 0 || a.selected > 3) return base;
    // Formative checkpoint the learner has already answered on the lesson page: revealing its key here adds nothing they have not seen.
    return { ...base, attempted: { selected: a.selected, correct: a.selected === c.answer, correctChoice: c.answer, explanation: c.explanation } };
  });

  const context: LecturerContext = {
    course: { slug: course.slug, title: course.title, level: course.level, school: course.school, learnerOutcome: course.learnerOutcome },
    lesson: {
      id: lesson.id,
      title: lesson.title,
      position: `Lesson ${at + 1} of ${flat.length}, module "${mod.title}"`,
      objectives: lesson.objectives,
      explanation: lesson.explanation,
      example: lesson.example,
      workedExample: lesson.workedExample ?? null,
      misconception: lesson.misconception,
      exercisePrompt: lesson.exercise.prompt,
      checkpoints,
      recap: lesson.recap,
    },
    siblingLessonTitles: mod.lessons.filter((x) => x.id !== lesson.id).map((x) => x.title),
    progress: { completedLessons: learner.completedLessonIds ? learner.completedLessonIds.filter((id) => flat.some((x) => x.l.id === id)).length : null, totalLessons: flat.length },
    skills,
    prerequisiteGaps,
    weakSkills: weak,
    strongSkills: strong,
    goal: goalRole ? { roleName: goalRole.name, links } : null,
  };

  const excluded = [...ALWAYS_EXCLUDED];
  let trimmed = false;
  const used = () => estimateTokens(context);
  // Trim least useful material first until the budget holds.
  const steps: Array<[string, () => void]> = [
    ["sibling lesson titles", () => (context.siblingLessonTitles = [])],
    ["lesson exercise prompt", () => (context.lesson.exercisePrompt = "")],
    ["course learner outcome", () => (context.course.learnerOutcome = cut(context.course.learnerOutcome, 120))],
    ["worked example", () => (context.lesson.workedExample = null)],
    ["lesson explanation (shortened)", () => (context.lesson.explanation = cut(context.lesson.explanation, Math.max(400, Math.floor(limit * 4 * 0.35))))],
    ["lesson example body (shortened)", () => (context.lesson.example = { ...context.lesson.example, body: cut(context.lesson.example.body, 300) })],
  ];
  for (const [what, apply] of steps) {
    if (used() <= limit) break;
    apply();
    excluded.push(`${what} (trimmed to fit the ${limit}-token budget)`);
    trimmed = true;
  }
  return { context, excluded, budget: { limitTokens: limit, usedTokens: used(), trimmed } };
}
