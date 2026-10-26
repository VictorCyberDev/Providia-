import type { Course } from "./course";
import { flattenLessons, type CourseProgress } from "./progress";

/**
 * Pure assessment, completion and certificate logic (M14.5, M14.6, M14.7). No framework or database imports.
 *
 * Everything that decides a result lives here and runs on the server only:
 *  - the assessment answer key never leaves the server before an attempt is graded;
 *  - choice order is shuffled per attempt from a stored seed, and grading re-derives the same order, so it is deterministic;
 *  - course completion is a conjunction of defined requirements, never a flag a client can send;
 *  - evidence intents are produced only for the two kinds this workstream may record (lesson_completed, assessment_passed).
 * AI never takes part in any of these decisions.
 */

type CourseForAssessment = Pick<Course, "slug" | "version" | "skills"> & { assessment: Pick<Course["assessment"], "passMark" | "items"> };

export const MIN_ITEMS_PER_SKILL = 2;
export const MAX_ASSESSMENT_ATTEMPTS_PER_DAY = 3;

// ----- seeded shuffling -----

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}
function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A deterministic permutation of 0..n-1 for (seed, key). The same inputs always give the same order. */
export function permutation(seed: string, key: string, n: number): number[] {
  const rnd = mulberry32(xmur3(`${seed}|${key}`)());
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  return p;
}

// ----- serving an attempt (no key) -----

export interface ServedItem {
  id: string;
  module: string;
  skill: string;
  prompt: string;
  /** Choice texts in the order shown to this learner for this attempt. */
  choices: string[];
}

/** Order the items are shown in for a seed. */
export function itemOrder(course: CourseForAssessment, seed: string): string[] {
  const ids = course.assessment.items.map((i) => i.id);
  return permutation(seed, "items", ids.length).map((i) => ids[i]!);
}

/**
 * Items for display: prompts and shuffled choices only. There is deliberately no `answer` and no `explanation` field,
 * and a unit test asserts that nothing derived from the key appears in the serialised value.
 */
export function serveItems(course: CourseForAssessment, seed: string, itemIds: string[]): ServedItem[] {
  const byId = new Map(course.assessment.items.map((i) => [i.id, i]));
  const out: ServedItem[] = [];
  for (const id of itemIds) {
    const it = byId.get(id);
    if (!it) continue;
    const perm = permutation(seed, id, it.choices.length);
    out.push({ id: it.id, module: it.module, skill: it.skill, prompt: it.prompt, choices: perm.map((orig) => it.choices[orig]!) });
  }
  return out;
}

// ----- grading -----

export type GradeRejection = "item-set-mismatch" | "unknown-item" | "bad-choice" | "not-an-object";

export interface GradedItem {
  id: string;
  skill: string;
  chosen: number | null;
  correct: boolean;
  /** Index of the correct choice in the order shown to the learner. Only ever returned after grading. */
  correctShown: number;
  explanation: string;
}

export interface SkillScore {
  skill: string;
  total: number;
  answered: number;
  correct: number;
  score: number;
  /** answered at least MIN_ITEMS_PER_SKILL items of the skill and scored at least passMark over all of the skill's items. */
  passed: boolean;
}

export type AssessmentResult =
  | { ok: false; reason: GradeRejection }
  | { ok: true; total: number; correct: number; answered: number; score: number; passed: boolean; passMark: number; items: GradedItem[]; skills: SkillScore[] };

export const meetsMark = (correct: number, total: number, mark: number): boolean => total > 0 && correct >= mark * total - 1e-9;

/**
 * Grades an attempt. `itemIds` is the set stored when the attempt started; `answers` maps an item id to the SHOWN choice index
 * (0..3) or null for a blank. Unknown ids, ids outside the attempt, non-integer or out-of-range choices reject the whole submission.
 * Blank items are wrong. The stored seed maps shown positions back to the key, so grading is deterministic.
 */
export function gradeAssessment(course: CourseForAssessment, seed: string, itemIds: string[], answers: unknown): AssessmentResult {
  if (typeof answers !== "object" || answers === null || Array.isArray(answers)) return { ok: false, reason: "not-an-object" };
  const items = course.assessment.items;
  const served = new Set(itemIds);
  const known = new Set(items.map((i) => i.id));
  if (served.size !== itemIds.length || served.size !== known.size || [...served].some((id) => !known.has(id))) return { ok: false, reason: "item-set-mismatch" };
  const given = answers as Record<string, unknown>;
  for (const k of Object.keys(given)) if (!served.has(k)) return { ok: false, reason: "unknown-item" };
  const graded: GradedItem[] = [];
  for (const id of itemIds) {
    const it = items.find((x) => x.id === id)!;
    const raw = Object.prototype.hasOwnProperty.call(given, id) ? given[id] : null;
    if (raw !== null && raw !== undefined && !(typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < it.choices.length)) return { ok: false, reason: "bad-choice" };
    const chosen = raw === undefined ? null : (raw as number | null);
    const perm = permutation(seed, id, it.choices.length);
    const correctShown = perm.indexOf(it.answer);
    graded.push({ id, skill: it.skill, chosen, correct: chosen !== null && chosen === correctShown, correctShown, explanation: it.explanation });
  }
  const correct = graded.filter((g) => g.correct).length;
  const total = graded.length;
  const skills: SkillScore[] = [];
  for (const skill of [...new Set(items.map((i) => i.skill))].sort()) {
    const mine = graded.filter((g) => g.skill === skill);
    const c = mine.filter((g) => g.correct).length;
    const answered = mine.filter((g) => g.chosen !== null).length;
    skills.push({ skill, total: mine.length, answered, correct: c, score: mine.length ? c / mine.length : 0, passed: answered >= MIN_ITEMS_PER_SKILL && mine.length >= MIN_ITEMS_PER_SKILL && meetsMark(c, mine.length, course.assessment.passMark) });
  }
  return { ok: true, total, correct, answered: graded.filter((g) => g.chosen !== null).length, score: total ? correct / total : 0, passed: meetsMark(correct, total, course.assessment.passMark), passMark: course.assessment.passMark, items: graded, skills };
}

// ----- course completion -----

export interface CompletionInput {
  lessonsPassed: ReadonlySet<string> | readonly string[];
  /** Best graded assessment score for THIS course version, or null if none was graded. */
  bestAssessmentScore: number | null;
  /** undefined means "could not be determined": it never counts as accepted. */
  projectAccepted: boolean | undefined;
}

export interface Requirement {
  key: "lessons" | "assessment" | "project";
  met: boolean;
  label: string;
  detail: string;
}

export interface CompletionState {
  complete: boolean;
  requirements: Requirement[];
}

/**
 * The defined completion requirements: every lesson passed, assessment at or above the pass mark, and, only when the course
 * says projectRequired, an accepted project. Anything unknown counts as not met.
 */
export function evaluateCompletion(course: Pick<Course, "modules" | "completion">, input: CompletionInput): CompletionState {
  const passed = input.lessonsPassed instanceof Set ? input.lessonsPassed : new Set(input.lessonsPassed);
  const lessons = flattenLessons(course);
  const done = lessons.filter((l) => passed.has(l.id)).length;
  const reqs: Requirement[] = [
    { key: "lessons", met: lessons.length > 0 && done === lessons.length, label: "Pass the checkpoint of every lesson", detail: `${done} of ${lessons.length} lessons passed` },
  ];
  const mark = course.completion.assessmentPassMark;
  const s = input.bestAssessmentScore;
  const aMet = s !== null && Number.isFinite(s) && s >= mark - 1e-9;
  reqs.push({ key: "assessment", met: aMet, label: `Score at least ${Math.round(mark * 100)}% on the course assessment`, detail: s === null ? "No graded attempt yet" : `Best score ${Math.round(s * 100)}%` });
  if (course.completion.projectRequired) {
    reqs.push({ key: "project", met: input.projectAccepted === true, label: "Have your course project accepted", detail: input.projectAccepted === true ? "Project accepted" : input.projectAccepted === false ? "No accepted project yet" : "Project status could not be determined" });
  }
  return { complete: reqs.every((r) => r.met), requirements: reqs };
}

// ----- career evidence intents (M14.7) -----

export interface EvidenceIntent {
  skill: string;
  kind: "lesson_completed" | "assessment_passed";
  sourceRef: string;
  courseSlug: string;
  courseVersion: string;
  score?: number;
}

export const lessonsSourceRef = (c: Pick<Course, "slug" | "version">) => `learn:${c.slug}@${c.version}:lessons`;
export const assessmentSourceRef = (c: Pick<Course, "slug" | "version">) => `learn:${c.slug}@${c.version}:assessment`;

/**
 * Finishing every lesson records lesson_completed (authority system) for each of the course's skills, and nothing before that.
 * A lesson only counts as passed when the server scored its checkpoint, which `progress` already encodes.
 */
export function lessonEvidenceIntents(course: Pick<Course, "slug" | "version" | "skills">, progress: Pick<CourseProgress, "allLessonsPassed" | "meanBestScore">): EvidenceIntent[] {
  if (!progress.allLessonsPassed) return [];
  const seen = new Set<string>();
  const out: EvidenceIntent[] = [];
  for (const s of course.skills) {
    if (seen.has(s.skill)) continue;
    seen.add(s.skill);
    out.push({ skill: s.skill, kind: "lesson_completed", sourceRef: lessonsSourceRef(course), courseSlug: course.slug, courseVersion: course.version, ...(progress.meanBestScore !== null ? { score: round3(progress.meanBestScore) } : {}) });
  }
  return out;
}

/**
 * Passing the course assessment records assessment_passed per skill, only for skills where the learner answered at least two
 * items and scored at least the pass mark on that skill's items, and only when the overall attempt passed.
 */
export function assessmentEvidenceIntents(course: Pick<Course, "slug" | "version">, result: AssessmentResult): EvidenceIntent[] {
  if (!result.ok || !result.passed) return [];
  return result.skills.filter((s) => s.passed).map((s) => ({ skill: s.skill, kind: "assessment_passed" as const, sourceRef: assessmentSourceRef(course), courseSlug: course.slug, courseVersion: course.version, score: round3(s.score) }));
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

// ----- certificates -----

/** PVD-XXXX-XXXX-XXXX in a 32-character alphabet without 0/1/I/L/O/U look-alikes. The random part has 60 bits and is minted in the database. */
export const CERTIFICATE_ID_PATTERN = /^PVD-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

export const normaliseCertificateId = (raw: string): string => raw.trim().toUpperCase();
export const isCertificateId = (raw: string): boolean => CERTIFICATE_ID_PATTERN.test(raw);

export const CERTIFICATE_SCOPE =
  "This certificate records that the named learner completed a specific version of a Providia course by meeting that course's published completion requirements. It is evidence of course completion only.";

export const CERTIFICATE_NOT_CLAIMED: readonly string[] = [
  "It is not an accreditation, and Providia is not an awarding body.",
  "It is not a licence, a regulated qualification or a professional credential.",
  "It does not state that the holder is qualified for any job.",
  "It does not claim mastery of any skill beyond what the course assessment tested.",
  "A name shown here was typed by the learner. Providia has not checked anyone's identity, so this page cannot tell you who the person is.",
];

export interface CertificateSkill {
  skill: string;
  /** "assessed" only when the learner's passing attempt met the per-skill rule; otherwise "covered" (taught, not separately assessed). */
  basis: "assessed" | "covered";
}

/** Skills shown on a certificate. Honest about the basis: only per-skill passes are labelled assessed. */
export function certificateSkills(course: Pick<Course, "skills">, skillScores: ReadonlyArray<Pick<SkillScore, "skill" | "passed">>): CertificateSkill[] {
  const passed = new Set(skillScores.filter((s) => s.passed).map((s) => s.skill));
  return course.skills.map((s) => ({ skill: s.skill, basis: passed.has(s.skill) ? ("assessed" as const) : ("covered" as const) }));
}

/** What a public verification page may show. The name appears only with the learner's consent. */
export interface PublicCertificateView {
  id: string;
  status: "valid" | "revoked";
  courseTitle: string;
  courseSlug: string;
  courseVersion: string;
  completedAt: string;
  issuedAt: string;
  revokedAt: string | null;
  learnerName: string | null;
  skills: CertificateSkill[];
}

export function publicCertificateView(row: { certificate_id: string; status: string; course_title: string; course_slug: string; course_version: string; completed_at: string; issued_at: string; revoked_at: string | null; learner_name: string | null; name_public: boolean; skills: unknown }): PublicCertificateView {
  const skills = Array.isArray(row.skills) ? (row.skills as unknown[]).filter((s): s is CertificateSkill => typeof s === "object" && s !== null && typeof (s as CertificateSkill).skill === "string" && ((s as CertificateSkill).basis === "assessed" || (s as CertificateSkill).basis === "covered")) : [];
  return {
    id: row.certificate_id,
    status: row.status === "revoked" ? "revoked" : "valid",
    courseTitle: row.course_title,
    courseSlug: row.course_slug,
    courseVersion: row.course_version,
    completedAt: row.completed_at,
    issuedAt: row.issued_at,
    revokedAt: row.revoked_at,
    learnerName: row.name_public && row.learner_name ? row.learner_name : null,
    skills,
  };
}
