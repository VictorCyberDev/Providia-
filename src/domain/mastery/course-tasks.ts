import type { Course } from "@/domain/learn/course";
import { rubricSchema, type Rubric } from "./rubric";
import type { TaskKind } from "./tasks";

/**
 * Course projects and simulations as mastery tasks. Pure: no I/O, no clock, no AI.
 *
 * A course file carries free-form rubrics (excellent / adequate / insufficient descriptors, no machine checks). That cannot honestly
 * be turned into ground-truth checks, so the rubric built here has exactly two kinds of criteria:
 *
 *   structural checks  (all REQUIRED, none `independent`): one answer per deliverable or task, each with a minimum length and a
 *                      minimum number of different words, and no two answers identical. They prove effort and completeness only.
 *   judged criteria    one per course rubric criterion, scored 0..1 by a person or by an AI evaluator whose score is only a proposal.
 *
 * Because no check is independent, the acceptance policy (policy.ts) can never accept a course task with `rubric` authority. The only
 * way to `accepted` is a human reviewer's approval, which must still meet every judged minimum. AI alone never accepts.
 */

export const MIN_WORDS_PER_DELIVERABLE = 60;
export const MIN_DISTINCT_WORDS_PER_DELIVERABLE = 35;
export const MIN_WORDS_PER_SIM_TASK = 40;
export const MIN_DISTINCT_WORDS_PER_SIM_TASK = 25;
/** A judged criterion needs at least an "adequate" score; the weighted mean must reach this. */
export const COURSE_JUDGED_MIN = 0.5;
export const COURSE_JUDGED_MEAN = 0.65;

/** Task ids are slugs. The course version is part of the id, so a submission for 1.0.0 can never be mistaken for one for 1.1.0. */
export const courseTaskId = (slug: string, version: string): string => `${slug}-${version.replace(/\./g, "-")}`;

export function parseCourseTaskId(id: string): { slug: string; version: string } | null {
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(\d+)-(\d+)-(\d+)$/.exec(id);
  return m ? { slug: m[1]!, version: `${m[2]}.${m[3]}.${m[4]}` } : null;
}

export interface CourseTaskDef {
  kind: Extract<TaskKind, "course_project" | "course_simulation">;
  id: string;
  version: string;
  title: string;
  skills: string[];
  rubric: Rubric;
  course: { slug: string; version: string };
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "criterion";
const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`;
};

function judgedFrom(rubric: Course["project"]["rubric"]) {
  return rubric.map((r, i) => ({
    id: `c${i + 1}-${slugify(r.criterion)}`,
    label: clip(r.criterion, 190),
    descriptor: `${clip(r.excellent, 250)} (Adequate: ${clip(r.adequate, 150)} Insufficient: ${clip(r.insufficient, 120)})`,
    minScore: COURSE_JUDGED_MIN,
    weight: r.weight,
  }));
}

const dedupe = (xs: string[]) => [...new Set(xs)];

function build(course: Course, kind: CourseTaskDef["kind"]): CourseTaskDef | null {
  const sim = course.simulation;
  if (kind === "course_simulation" && !sim) return null;
  const isSim = kind === "course_simulation" && !!sim;
  const prompts = isSim ? sim!.tasks : course.project.deliverables;
  const prefix = isSim ? "t" : "d";
  const root = isSim ? "tasks" : "deliverables";
  const noun = isSim ? "Task" : "Deliverable";
  const minWords = isSim ? MIN_WORDS_PER_SIM_TASK : MIN_WORDS_PER_DELIVERABLE;
  const minDistinct = isSim ? MIN_DISTINCT_WORDS_PER_SIM_TASK : MIN_DISTINCT_WORDS_PER_DELIVERABLE;
  const checks: Array<Record<string, unknown>> = prompts.flatMap((_, i) => [
    { kind: "min_words" as const, id: `${prefix}${i + 1}-length`, label: `${noun} ${i + 1} has at least ${minWords} words`, path: `${root}.${prefix}${i + 1}`, min: minWords, required: true, independent: false, weight: 1 },
    { kind: "min_distinct_words" as const, id: `${prefix}${i + 1}-variety`, label: `${noun} ${i + 1} uses at least ${minDistinct} different words`, path: `${root}.${prefix}${i + 1}`, min: minDistinct, required: true, independent: false, weight: 1 },
  ]);
  checks.push({ kind: "distinct", id: "answers-differ", label: `Every ${noun.toLowerCase()} has its own answer`, path: root, min: prompts.length, required: true, independent: false, weight: 1 });
  if (!isSim) checks.push({ kind: "links", id: "evidence-links", label: "A public https link to your work (optional)", path: "links", min: 1, required: false, independent: false, weight: 1 });
  const parsed = rubricSchema.safeParse({
    id: `course-${isSim ? "simulation" : "project"}-${course.slug}`.slice(0, 64),
    version: course.version,
    checks,
    judged: judgedFrom(isSim ? sim!.rubric : course.project.rubric),
    judgedMean: COURSE_JUDGED_MEAN,
  });
  if (!parsed.success) return null;
  return {
    kind,
    id: courseTaskId(course.slug, course.version),
    version: course.version,
    title: isSim ? sim!.title : course.project.title,
    skills: dedupe(course.project.skills),
    rubric: parsed.data,
    course: { slug: course.slug, version: course.version },
  };
}

/** The task definition for a course's project, built from the course file. Null only if the course file cannot form a valid rubric. */
export const courseProjectTask = (course: Course): CourseTaskDef | null => build(course, "course_project");
/** The task for a course's simulation, or null when the course has none. Evidence skills are the course project's skills: a simulation has no skill list of its own. */
export const courseSimulationTask = (course: Course): CourseTaskDef | null => build(course, "course_simulation");

const MAX_TEXT = 12_000;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\u0000/g, "").slice(0, MAX_TEXT) : undefined);

/** What a learner sends is normalised to exactly the slots the course defines. Unknown slots are dropped. Answers may arrive as an array (in order) or a map d1.. / t1.. */
export function sanitizeCourseContent(kind: CourseTaskDef["kind"], course: Course, raw: unknown): Record<string, unknown> {
  const isSim = kind === "course_simulation";
  const count = isSim ? (course.simulation?.tasks.length ?? 0) : course.project.deliverables.length;
  const prefix = isSim ? "t" : "d";
  const root = isSim ? "tasks" : "deliverables";
  const src = isObj(raw) ? raw[root] : undefined;
  const out: Record<string, string> = {};
  for (let i = 1; i <= count; i++) {
    const v = Array.isArray(src) ? src[i - 1] : isObj(src) ? src[`${prefix}${i}`] : undefined;
    const t = text(v);
    if (t && t.trim()) out[`${prefix}${i}`] = t;
  }
  return Object.keys(out).length ? { [root]: out } : {};
}

/** What learners and reviewers are told about an accepted course task. Shown wherever a course result is shown. */
export const COURSE_TASK_NOT_PROVEN = [
  "That the answers are your own unaided work: submissions are not proctored.",
  "That the answers are correct against ground truth: course rubrics are free-form, so no automated check verifies the content. Automated checks only confirm that each part was answered at some length.",
  "That an AI evaluator judged it: its scores are proposals. A person accepted this work.",
] as const;
