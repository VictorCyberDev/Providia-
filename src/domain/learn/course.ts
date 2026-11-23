import { z } from "zod";

/** Canonical course content model and quality gate. */
const text = (min: number) => z.string().trim().min(min);
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const LEVEL_UP_TO = ["learning", "practised", "assessed", "demonstrated"] as const;

const checkpoint = z.object({ question: text(15), choices: z.array(text(1)).length(4), answer: z.number().int().min(0).max(3), explanation: text(30) });
const watch = z.object({
  title: text(5),
  url: z.string().url().refine((v) => v.startsWith("https://"), "watch URL must use https"),
  durationMinutes: z.number().int().min(1).max(120),
  transcript: text(80).optional(),
}).optional();
const lesson = z.object({
  id,
  title: text(5),
  minutes: z.number().int().min(5).max(90),
  watch,
  objectives: z.array(text(15)).min(1).max(5),
  explanation: text(200),
  example: z.object({ title: text(5), body: text(80) }),
  workedExample: z.object({ title: text(5), steps: z.array(text(15)).min(3) }).optional(),
  misconception: z.object({ belief: text(15), correction: text(40) }),
  exercise: z.object({ prompt: text(60), guidance: text(40), selfCheck: text(30) }),
  checkpoint: z.array(checkpoint).min(1),
  recap: text(40),
});
const module_ = z.object({ id, title: text(5), summary: text(40), lessons: z.array(lesson).min(2) });
const rubricCriterion = z.object({ criterion: text(5), weight: z.number().positive().max(1), excellent: text(20), adequate: text(20), insufficient: text(20) });

export const courseSchema = z.object({
  slug: id,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  title: text(5),
  summary: text(200),
  school: z.enum(["ai", "sw", "lead", "career"]),
  cluster: text(3),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  estimatedHours: z.number().min(2).max(60),
  audience: text(40),
  learnerOutcome: text(60),
  prerequisites: z.array(id),
  prerequisiteKnowledge: text(10),
  objectives: z.array(text(20)).min(4).max(12),
  skills: z.array(z.object({ skill: z.string().regex(/^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/), upTo: z.enum(LEVEL_UP_TO) })).min(2),
  roles: z.array(id).min(1),
  modules: z.array(module_).min(4),
  assessment: z.object({ passMark: z.number().min(0.6).max(0.95), items: z.array(z.object({ id, module: id, skill: z.string(), prompt: text(30), choices: z.array(text(1)).length(4), answer: z.number().int().min(0).max(3), explanation: text(30) })).min(10) }),
  project: z.object({ title: text(8), brief: text(200), deliverables: z.array(text(15)).min(2), rubric: z.array(rubricCriterion).min(3), skills: z.array(z.string()).min(1), estimatedHours: z.number().min(1).max(30) }),
  simulation: z.object({ title: text(8), scenario: text(200), tasks: z.array(text(20)).min(3), rubric: z.array(rubricCriterion).min(3) }).optional(),
  references: z.array(z.object({ title: text(5), url: z.string().url(), note: text(15) })).min(1),
  completion: z.object({ lessons: z.literal("all"), assessmentPassMark: z.number().min(0.6).max(0.95), projectRequired: z.boolean() }),
  nextCourses: z.array(id),
  accessibilityNotes: text(20),
  reviewVolatility: z.enum(["low", "medium", "high"]),
  lastReviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type Course = z.infer<typeof courseSchema>;

/**
 * Separate, versioned short-course contract. Full-course courseSchema remains
 * unchanged; all original slugs, content hashes, progress and certificates keep
 * their historical interpretation.
 *
 * A short course is still structurally a Course: server scoring, projects,
 * completion and certificates reuse the same authoritative infrastructure.
 */
const legacyModule = courseSchema.shape.modules.element;
const visual = z.object({
  src: z.string().min(2).refine(v => (v.startsWith("/") && !v.startsWith("//")) || v.startsWith("https://"), "visual requires safe source"),
  alt: z.string().min(30),
  textAlternative: z.string().min(80),
  rights: z.string().min(20),
});
const shortModule = legacyModule.extend({
  lessons: z.array(legacyModule.shape.lessons.element).min(1).max(7),
  visual,
});
const legacyAssessment = courseSchema.shape.assessment;
const legacyProject = courseSchema.shape.project;

export const shortCourseSchema = courseSchema.extend({
  format: z.literal("short-v1"),
  estimatedHours: z.number().min(0.5).max(1.5),
  modules: z.array(shortModule).min(1).max(3),
  assessment: legacyAssessment.extend({
    items: z.array(legacyAssessment.shape.items.element).min(5).max(12),
  }),
  project: legacyProject.extend({
    estimatedHours: z.number().min(0.25).max(2),
  }),
  completion: courseSchema.shape.completion.extend({
    projectRequired: z.literal(true),
  }),
}).superRefine((c, ctx) => {
  const lessons = c.modules.flatMap(m => m.lessons);
  if (lessons.length < 3 || lessons.length > 7) {
    ctx.addIssue({ code: "custom", path: ["modules"], message: "Short course needs 3–7 actual lessons." });
  }
  const minutes = lessons.reduce((n, l) => n + l.minutes, 0);
  if (minutes < 30 || minutes > 90) {
    ctx.addIssue({ code: "custom", path: ["modules"], message: "Short-course lesson time must total 30–90 minutes." });
  }
  if (Math.abs(c.estimatedHours * 60 - minutes) > 15) {
    ctx.addIssue({ code: "custom", path: ["estimatedHours"], message: "Duration estimate must match the lesson plan." });
  }
  const moduleIds = new Set(c.modules.map(m => m.id));
  for (const item of c.assessment.items) {
    if (!moduleIds.has(item.module)) ctx.addIssue({ code: "custom", path: ["assessment"], message: "Assessment must reference an existing module." });
  }
});

export type ShortCourse = z.infer<typeof shortCourseSchema>;
// Any short-course contract retains every field used by Course services.
export type AnyCourse = Course | ShortCourse;

export function validateAnyCourse(raw: unknown) {
  if (raw && typeof raw === "object" && "format" in raw) {
    return shortCourseSchema.safeParse(raw);
  }
  return courseSchema.safeParse(raw);
}

export interface MatrixEntry { n: number; slug: string; title: string; school: string; schoolName: string; cluster: string }
export const THRESHOLDS = { minLessonWords: 200, minLessonsPerCourse: 8, minModules: 4, minAssessmentItems: 10, duplicateJaccard: 0.55 } as const;
export const wordCount = (s: string) => (s.replace(/[`*_#>|\-]/g, " ").match(/[A-Za-z0-9'’]+/g) ?? []).length;
const BANNED = /lorem ipsum|\btodo\b|coming soon|\btbd\b|\[placeholder|insert (text|content) here|to be written/i;
function shingles(s: string, k = 5): Set<string> { const w = (s.toLowerCase().match(/[a-z0-9']+/g) ?? []); const out = new Set<string>(); for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(" ")); return out; }
function jaccard(a: Set<string>, b: Set<string>): number { if (!a.size || !b.size) return 0; let inter = 0; for (const x of a) if (b.has(x)) inter++; return inter / (a.size + b.size - inter); }
export interface CourseAuditResult { slug: string; ok: boolean; problems: string[] }
export interface AuditCounts { courses: number; modules: number; lessons: number; objectives: number; exercises: number; checkpoints: number; assessmentItems: number; assessments: number; projects: number; simulations: number; roleMappings: number; skillMappings: number; lessonWords: number; references: number }
export interface AuditReport { counts: AuditCounts; matrixTotal: number; authoredSlugs: string[]; missingSlugs: string[]; results: CourseAuditResult[]; crossCourseProblems: string[]; passing: number }

export function auditCourses(rawCourses: Array<{ file: string; data: unknown }>, matrix: MatrixEntry[], skillIds?: Set<string>, roleIds?: Set<string>): AuditReport {
  const bySlug = new Map(matrix.map((m) => [m.slug, m]));
  const results: CourseAuditResult[] = [];
  const parsed: Course[] = [];
  const counts: AuditCounts = { courses: 0, modules: 0, lessons: 0, objectives: 0, exercises: 0, checkpoints: 0, assessmentItems: 0, assessments: 0, projects: 0, simulations: 0, roleMappings: 0, skillMappings: 0, lessonWords: 0, references: 0 };
  for (const { file, data } of rawCourses) {
    const problems: string[] = [];
    const r = validateAnyCourse(data);
    const slugGuess = (data as { slug?: string })?.slug ?? file;
    if (!r.success) { for (const i of r.error.issues.slice(0, 8)) problems.push(`schema: ${i.path.join(".")}: ${i.message}`); results.push({ slug: String(slugGuess), ok: false, problems }); continue; }
    const c = r.data;
    parsed.push(c);
    const m = bySlug.get(c.slug);
    if (!m) problems.push("slug is not in the curriculum matrix"); else { if (m.title !== c.title) problems.push(`title differs from matrix ("${m.title}")`); if (m.school !== c.school) problems.push(`school differs from matrix (${m.school})`); }
    if (file !== `${c.slug}.json`) problems.push(`file name ${file} does not match slug`);
    if (c.prerequisites.includes(c.slug)) problems.push("is its own prerequisite");
    for (const p of c.prerequisites) if (!bySlug.has(p)) problems.push(`unknown prerequisite course ${p}`);
    for (const n of c.nextCourses) if (!bySlug.has(n)) problems.push(`unknown next course ${n}`);
    const isShort = 'format' in c && c.format === 'short-v1';
    if (c.modules.length < (isShort ? 1 : THRESHOLDS.minModules)) problems.push(`only ${c.modules.length} modules`);
    const lessons = c.modules.flatMap((mod) => mod.lessons);
    if (lessons.length < (isShort ? 3 : THRESHOLDS.minLessonsPerCourse)) problems.push(`only ${lessons.length} lessons`);
    const moduleIds = new Set(c.modules.map((x) => x.id));
    if (moduleIds.size !== c.modules.length) problems.push("duplicate module ids");
    const lessonIds = lessons.map((l) => l.id);
    if (new Set(lessonIds).size !== lessonIds.length) problems.push("duplicate lesson ids");
    for (const l of lessons) { const w = wordCount(l.explanation); counts.lessonWords += w + wordCount(l.example.body); if (w < THRESHOLDS.minLessonWords) problems.push(`lesson ${l.id}: explanation only ${w} words`); if (l.checkpoint.some((q) => new Set(q.choices.map((x) => x.trim().toLowerCase())).size !== 4)) problems.push(`lesson ${l.id}: duplicate choices in a checkpoint`); }
    const items = c.assessment.items;
    if (items.length < (isShort ? 5 : THRESHOLDS.minAssessmentItems)) problems.push(`assessment has ${items.length} items`);
    for (const it of items) if (!moduleIds.has(it.module)) problems.push(`assessment item ${it.id} references unknown module ${it.module}`);
    for (const mod of c.modules) if (!items.some((it) => it.module === mod.id)) problems.push(`no assessment item covers module ${mod.id}`);
    const answers = items.map((x) => x.answer);
    for (let a = 0; a < 4; a++) if (items.length >= 10 && answers.filter((x) => x === a).length / items.length > 0.6) problems.push(`assessment answers are lopsided (position ${a})`);
    if (new Set(items.map((x) => x.id)).size !== items.length) problems.push("duplicate assessment item ids");
    const sum = (rub: Array<{ weight: number }>) => rub.reduce((s, x) => s + x.weight, 0);
    if (Math.abs(sum(c.project.rubric) - 1) > 0.01) problems.push("project rubric weights do not sum to 1");
    if (c.simulation && Math.abs(sum(c.simulation.rubric) - 1) > 0.01) problems.push("simulation rubric weights do not sum to 1");
    if (c.completion.assessmentPassMark !== c.assessment.passMark) problems.push("completion pass mark differs from assessment pass mark");
    const taught = new Set(c.skills.map((s) => s.skill));
    for (const it of items) if (!taught.has(it.skill)) problems.push(`assessment item ${it.id} tests skill ${it.skill} that the course does not list`);
    for (const s of c.project.skills) if (!taught.has(s)) problems.push(`project skill ${s} not among course skills`);
    if (skillIds) for (const s of c.skills) if (!skillIds.has(s.skill)) problems.push(`skill ${s.skill} not in the skill registry`);
    if (roleIds) for (const r of c.roles) if (!roleIds.has(r)) problems.push(`role ${r} not in the role registry`);
    const blob = JSON.stringify(c);
    if (BANNED.test(blob)) problems.push("contains placeholder language");
    const sh = lessons.map((l) => shingles(l.explanation));
    for (let i = 0; i < sh.length; i++) for (let j = i + 1; j < sh.length; j++) if (jaccard(sh[i]!, sh[j]!) > THRESHOLDS.duplicateJaccard) problems.push(`lessons ${lessons[i]!.id} and ${lessons[j]!.id} are near-duplicates`);
    counts.courses++; counts.modules += c.modules.length; counts.lessons += lessons.length; counts.objectives += c.objectives.length + lessons.reduce((s, l) => s + l.objectives.length, 0); counts.exercises += lessons.length; counts.checkpoints += lessons.reduce((s, l) => s + l.checkpoint.length, 0); counts.assessmentItems += items.length; counts.assessments += 1; counts.projects += 1; counts.simulations += c.simulation ? 1 : 0; counts.roleMappings += c.roles.length; counts.skillMappings += c.skills.length; counts.references += c.references.length;
    results.push({ slug: c.slug, ok: problems.length === 0, problems });
  }
  const cross: string[] = [];
  const idx = new Map(parsed.map((c) => [c.slug, c]));
  const state = new Map<string, 1 | 2>();
  const visit = (s: string, trail: string[]) => { if (state.get(s) === 2) return; if (state.get(s) === 1) { cross.push(`course prerequisite cycle: ${[...trail, s].join(" -> ")}`); return; } state.set(s, 1); for (const p of idx.get(s)?.prerequisites ?? []) if (idx.has(p)) visit(p, [...trail, s]); state.set(s, 2); };
  for (const c of parsed) visit(c.slug, []);
  const all = parsed.flatMap((c) => c.modules.flatMap((m) => m.lessons.map((l) => ({ c: c.slug, l: l.id, s: shingles(l.explanation) }))));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { if (all[i]!.c === all[j]!.c) continue; if (jaccard(all[i]!.s, all[j]!.s) > THRESHOLDS.duplicateJaccard) cross.push(`near-duplicate lessons across courses: ${all[i]!.c}/${all[i]!.l} and ${all[j]!.c}/${all[j]!.l}`); }
  const authored = parsed.map((c) => c.slug);
  return { counts, matrixTotal: matrix.length, authoredSlugs: authored, missingSlugs: matrix.map((m) => m.slug).filter((s) => !authored.includes(s)), results, crossCourseProblems: cross, passing: results.filter((r) => r.ok).length };
}
