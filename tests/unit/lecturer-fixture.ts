import { collectRegistry } from "../../src/domain/career/registry";
import type { CareerFramework, EvidenceRecord } from "../../src/domain/career/types";
import { courseSchema, type Course } from "../../src/domain/learn/course";
import type { LearnerSummary } from "../../src/domain/lecturer/types";

/** Synthetic test fixture (not product content): a small, schema-valid course and skill graph. */
const para = (topic: string) => `${topic} is explained here in plain language so a learner can follow each step and see why it matters in practice, with enough detail to stand alone.`.repeat(2);

const lesson = (n: number) => ({
  id: `lesson-${n}`,
  title: `Lesson ${n} on tokens`,
  minutes: 20,
  objectives: [`Explain what a token is in lesson ${n}`, `Use tokens to estimate cost in lesson ${n}`],
  explanation: para(`Tokens in lesson ${n}`),
  example: { title: `Example ${n}`, body: `A short example of counting tokens for lesson ${n}, shown with a small sentence and its pieces.` },
  workedExample: { title: `Worked example ${n}`, steps: [`Split the sentence into pieces for lesson ${n}`, `Count each piece carefully for lesson ${n}`, `Add the counts to get the total for lesson ${n}`] },
  misconception: { belief: `A token is always exactly one word (lesson ${n})`, correction: `Tokens are pieces of text and can be parts of words, so counts differ from word counts (lesson ${n}).` },
  exercise: { prompt: `Count the tokens in a sentence of your own and explain how you got the number for lesson ${n}.`, guidance: `Split first, then count, then check against the tool for lesson ${n}.`, selfCheck: `Does your count differ from the word count, and can you say why for lesson ${n}?` },
  checkpoint: [
    { question: `What is a token in lesson ${n}?`, choices: ["A piece of text", "A whole page", "A secret code", "A picture"], answer: 0, explanation: `A token is a piece of text the model reads, not a whole page (lesson ${n}).` },
    { question: `Why can token count differ from word count in lesson ${n}?`, choices: ["Words are split into pieces", "Tokens are random", "Words are deleted", "Counts never differ"], answer: 0, explanation: `Words are often split into several pieces, so the counts differ (lesson ${n}).` },
  ],
  recap: `Tokens are pieces of text; counts differ from words and drive cost (lesson ${n}).`,
});

export const ASSESSMENT_PROMPT = "Which statement best describes how a tokenizer splits an unfamiliar long word?";

export function makeCourse(): Course {
  const modules = [1, 2, 3, 4].map((m) => ({ id: `module-${m}`, title: `Module ${m}`, summary: `Summary of module ${m} that covers the ideas taught in its two lessons in order.`.repeat(1), lessons: [lesson(m * 2 - 1), lesson(m * 2)] }));
  const items = Array.from({ length: 10 }, (_, i) => ({
    id: `item-${i + 1}`,
    module: `module-${(i % 4) + 1}`,
    skill: "ai.c",
    prompt: i === 0 ? ASSESSMENT_PROMPT : `Assessment question number ${i + 1} about how tokenizers handle text in real systems?`,
    choices: ["Splits into sub-word pieces", "Always one word", "Deletes it", "Ignores it"],
    answer: 0,
    explanation: `Sub-word splitting is how tokenizers cope with unfamiliar words (item ${i + 1}).`,
  }));
  const rubric = [1, 2, 3].map((i) => ({ criterion: `Criterion ${i} quality`, weight: 0.3, excellent: `Excellent work on criterion ${i} shown clearly.`, adequate: `Adequate work on criterion ${i} shown partly.`, insufficient: `Insufficient work on criterion ${i} shown.` }));
  return courseSchema.parse({
    slug: "tokens-101",
    version: "1.0.0",
    title: "Tokens 101",
    summary: para("This course"),
    school: "ai",
    cluster: "Foundations",
    level: "beginner",
    estimatedHours: 6,
    audience: "Beginners who want to understand how language models read text.",
    learnerOutcome: "Estimate token counts and explain why they matter for cost and limits.",
    prerequisites: [],
    prerequisiteKnowledge: "Basic reading.",
    objectives: ["Explain what a token is", "Estimate token counts", "Relate tokens to cost", "Explain context limits"],
    skills: [{ skill: "ai.c", upTo: "assessed" }, { skill: "ai.d", upTo: "practised" }],
    roles: ["ai-analyst"],
    modules,
    assessment: { passMark: 0.7, items },
    project: { title: "Token cost report", brief: para("The project"), deliverables: ["A cost table with sources", "A short written explanation"], rubric, skills: ["ai.c"], estimatedHours: 4 },
    references: [{ title: "A reference", url: "https://example.com/ref", note: "Background reading for tokens." }],
    completion: { lessons: "all", assessmentPassMark: 0.7, projectRequired: true },
    nextCourses: [],
    accessibilityNotes: "All content is text and works with screen readers.",
    reviewVolatility: "low",
    lastReviewed: "2026-01-01",
  });
}

const sk = (id: string, name: string, prerequisites: string[]) => ({ id, name, summary: `${name} summary`, competency: "ai.core", prerequisites, related: [] });
export const framework: CareerFramework = {
  info: { vertical: "ai", version: "test", basis: "test framework", reviewedOn: "2026-01-01" },
  competencies: [{ id: "ai.core", name: "Core", summary: "Core" }],
  skills: [sk("ai.a", "Reading text", []), sk("ai.b", "Counting basics", ["ai.a"]), sk("ai.c", "Token counting", ["ai.b"]), sk("ai.d", "Cost estimation", ["ai.a"])],
  roles: [
    { id: "ai-analyst", name: "AI Analyst", family: "ai", summary: "Analyses", requirements: [{ skill: "ai.c", importance: "core", target: "assessed", why: "Analysts budget model usage from token counts." }] },
    { id: "unrelated-role", name: "Unrelated Role", family: "ai", summary: "Other", requirements: [{ skill: "ai.a", importance: "core", target: "practised", why: "Unrelated requirement for testing." }] },
  ],
};
export const registry = collectRegistry([framework]);

export const ev = (skill: string, kind: EvidenceRecord["kind"], authority: EvidenceRecord["authority"], n = 1): EvidenceRecord => ({ id: `e${skill}${kind}${n}`, skill, kind, authority, at: "2026-02-01T00:00:00Z" });

export const learner = (over: Partial<LearnerSummary> = {}): LearnerSummary => ({ evidence: [], completedLessonIds: null, checkpointAttempts: [], attemptSummary: null, ...over });

/** Evidence that satisfies every prerequisite so remediation does not trigger. */
export const foundations = [ev("ai.a", "lesson_completed", "system"), ev("ai.b", "lesson_completed", "system")];
