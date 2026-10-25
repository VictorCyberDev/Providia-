import type { Course } from "./course";

/**
 * Pure lesson and course progress logic (M14.4, M14.5). No framework or database imports.
 *
 * Progress is server-authoritative: a lesson counts as complete ONLY when the learner submitted its checkpoint
 * answers and the server scored them at or above LESSON_PASS_THRESHOLD. Nothing here accepts a client "completed" flag.
 * LESSON_PASS_THRESHOLD is mirrored in migration 0050 (learn_lesson_threshold); a unit test keeps the two equal.
 */
export const LESSON_PASS_THRESHOLD = 0.6;

type CourseShape = Pick<Course, "modules">;
export type LessonShape = Course["modules"][number]["lessons"][number];

export interface FlatLesson {
  id: string;
  title: string;
  minutes: number;
  moduleId: string;
  moduleTitle: string;
  moduleIndex: number;
  indexInCourse: number;
}

/** Lessons in curriculum order, each with its module. */
export function flattenLessons(course: CourseShape): FlatLesson[] {
  const out: FlatLesson[] = [];
  course.modules.forEach((m, moduleIndex) => {
    for (const l of m.lessons) out.push({ id: l.id, title: l.title, minutes: l.minutes, moduleId: m.id, moduleTitle: m.title, moduleIndex, indexInCourse: out.length });
  });
  return out;
}

export function lessonNeighbours(course: CourseShape, lessonId: string): { current: FlatLesson | null; previous: FlatLesson | null; next: FlatLesson | null } {
  const all = flattenLessons(course);
  const i = all.findIndex((l) => l.id === lessonId);
  if (i < 0) return { current: null, previous: null, next: null };
  return { current: all[i]!, previous: all[i - 1] ?? null, next: all[i + 1] ?? null };
}

// ----- what a page may show before an attempt -----

export interface DisplayQuestion {
  question: string;
  choices: string[];
}

/** The ONLY projection of a checkpoint that pages use: questions and choices. No `answer`, no `explanation`. */
export function checkpointForDisplay(lesson: Pick<LessonShape, "checkpoint">): DisplayQuestion[] {
  return lesson.checkpoint.map((q) => ({ question: q.question, choices: [...q.choices] }));
}

// ----- scoring a lesson's checkpoint (server side) -----

export type CheckpointRejection = "not-an-array" | "wrong-length" | "bad-choice";
export interface CheckpointQuestionResult {
  chosen: number | null;
  correct: boolean;
  answer: number;
}
export type CheckpointScore =
  | { ok: false; reason: CheckpointRejection }
  | { ok: true; total: number; correct: number; answered: number; score: number; passed: boolean; perQuestion: CheckpointQuestionResult[] };

/**
 * Scores submitted checkpoint answers against the lesson's key. `answers[i]` is the chosen choice index for question i,
 * or null when left blank (counts as wrong). Anything that is not exactly one integer 0..3 or null per question is rejected
 * outright, so a malformed or padded payload can never score.
 */
export function scoreCheckpoint(lesson: Pick<LessonShape, "checkpoint">, answers: unknown): CheckpointScore {
  if (!Array.isArray(answers)) return { ok: false, reason: "not-an-array" };
  const key = lesson.checkpoint;
  if (answers.length !== key.length) return { ok: false, reason: "wrong-length" };
  const perQuestion: CheckpointQuestionResult[] = [];
  for (let i = 0; i < key.length; i++) {
    const a: unknown = answers[i];
    if (a !== null && !(typeof a === "number" && Number.isInteger(a) && a >= 0 && a <= 3)) return { ok: false, reason: "bad-choice" };
    perQuestion.push({ chosen: a as number | null, correct: a === key[i]!.answer, answer: key[i]!.answer });
  }
  const correct = perQuestion.filter((q) => q.correct).length;
  const total = key.length;
  const score = total === 0 ? 0 : correct / total;
  return { ok: true, total, correct, answered: perQuestion.filter((q) => q.chosen !== null).length, score, passed: total > 0 && score >= LESSON_PASS_THRESHOLD, perQuestion };
}

// ----- course progress from stored rows -----

export interface LessonProgressRow {
  lessonId: string;
  passed: boolean;
  bestScore: number | null;
  attempts: number;
}

export type LessonState = "passed" | "attempted" | "not-started";

export interface ModuleProgress {
  moduleId: string;
  title: string;
  lessonsTotal: number;
  lessonsPassed: number;
}

export interface CourseProgress {
  lessonsTotal: number;
  lessonsPassed: number;
  /** Whole percent of lessons passed, 0..100. */
  percent: number;
  minutesTotal: number;
  minutesRemaining: number;
  states: Record<string, LessonState>;
  modules: ModuleProgress[];
  allLessonsPassed: boolean;
  /** Mean of the best checkpoint score of each passed lesson, or null before any lesson is passed. */
  meanBestScore: number | null;
}

/**
 * Course progress from stored lesson rows. Rows for lessons that are not in this course version are ignored,
 * and a row only counts as passed when its stored best score is at or above the threshold (defence in depth).
 */
export function courseProgress(course: CourseShape, rows: LessonProgressRow[]): CourseProgress {
  const flat = flattenLessons(course);
  const byId = new Map<string, LessonProgressRow>();
  for (const r of rows) {
    const prev = byId.get(r.lessonId);
    if (!prev || (r.bestScore ?? 0) > (prev.bestScore ?? 0)) byId.set(r.lessonId, r);
  }
  const states: Record<string, LessonState> = {};
  const passedScores: number[] = [];
  let minutesRemaining = 0;
  for (const l of flat) {
    const r = byId.get(l.id);
    const passed = !!r && r.passed === true && (r.bestScore ?? 0) >= LESSON_PASS_THRESHOLD;
    states[l.id] = passed ? "passed" : r && r.attempts > 0 ? "attempted" : "not-started";
    if (passed) passedScores.push(r!.bestScore!);
    else minutesRemaining += l.minutes;
  }
  const lessonsPassed = flat.filter((l) => states[l.id] === "passed").length;
  const modules = course.modules.map((m) => ({ moduleId: m.id, title: m.title, lessonsTotal: m.lessons.length, lessonsPassed: m.lessons.filter((l) => states[l.id] === "passed").length }));
  return {
    lessonsTotal: flat.length,
    lessonsPassed,
    percent: flat.length === 0 ? 0 : Math.floor((lessonsPassed / flat.length) * 100),
    minutesTotal: flat.reduce((n, l) => n + l.minutes, 0),
    minutesRemaining,
    states,
    modules,
    allLessonsPassed: flat.length > 0 && lessonsPassed === flat.length,
    meanBestScore: passedScores.length ? passedScores.reduce((a, b) => a + b, 0) / passedScores.length : null,
  };
}

/**
 * Where "Continue" goes. The last lesson the learner opened if it is still unfinished, otherwise the first unfinished
 * lesson in curriculum order, otherwise null (every lesson is passed). A stale lesson id from an older version is ignored.
 */
export function resumeTarget(course: CourseShape, progress: CourseProgress, lastLessonId: string | null | undefined): FlatLesson | null {
  const flat = flattenLessons(course);
  const last = lastLessonId ? flat.find((l) => l.id === lastLessonId) : undefined;
  if (last && progress.states[last.id] !== "passed") return last;
  return flat.find((l) => progress.states[l.id] !== "passed") ?? null;
}

/** Estimated reading and practice time in a friendly form: "45 min" or "2 h 15 min". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
}
