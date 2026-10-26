import { expect, test } from "@playwright/test";
import { buildContext, ALWAYS_EXCLUDED } from "../../src/domain/lecturer/context";
import { planTeaching } from "../../src/domain/lecturer/policy";
import { ev, foundations, learner, makeCourse, registry, ASSESSMENT_PROMPT } from "./lecturer-fixture";

const course = makeCourse();
const build = (l = learner(), goal: string | null = null, maxTokens?: number) => buildContext({ course, lessonId: "lesson-1", learner: l, goalRoleId: goal, registry, maxTokens })!;

test("context: unknown lesson returns null", () => {
  expect(buildContext({ course, lessonId: "nope", learner: learner(), registry })).toBeNull();
});

test("context minimisation: no assessment items, answers, raw evidence ids or identity fields are in the payload", () => {
  const b = build(learner({ evidence: [...foundations, ev("ai.c", "assessment_passed", "system")] }));
  const s = JSON.stringify(b.context);
  expect(s).not.toContain(ASSESSMENT_PROMPT);
  expect(s).not.toContain("item-1");
  expect(s).not.toMatch(/"answer"\s*:/);
  expect(s).not.toContain("eai.a"); // evidence record ids
  expect(s).not.toContain("2026-02-01"); // evidence timestamps
  expect(s).not.toMatch(/email|@|vault|password/i);
  expect(b.excluded).toEqual(expect.arrayContaining(ALWAYS_EXCLUDED));
  // only the derived level of relevant skills leaves
  expect(b.context.skills.find((x) => x.skill === "ai.c")?.level).toBe("assessed");
});

test("context: evidence for skills unrelated to the lesson never reaches the context", () => {
  const b = build(learner({ evidence: [ev("sw.other-skill", "assessment_passed", "system")] }));
  expect(JSON.stringify(b.context)).not.toContain("sw.other-skill");
});

test("context: checkpoint key is revealed only for a checkpoint the learner already answered", () => {
  const none = build();
  expect(none.context.lesson.checkpoints.every((c) => c.attempted === undefined)).toBe(true);
  expect(JSON.stringify(none.context)).not.toContain("correctChoice");
  const some = build(learner({ checkpointAttempts: [{ index: 0, selected: 2 }] }));
  expect(some.context.lesson.checkpoints[0].attempted).toMatchObject({ selected: 2, correct: false, correctChoice: 0 });
  expect(some.context.lesson.checkpoints[1].attempted).toBeUndefined();
});

test("context: correctness is computed server-side from the attempt, not accepted from the client", () => {
  const b = build(learner({ checkpointAttempts: [{ index: 0, selected: 0 }] }));
  expect(b.context.lesson.checkpoints[0].attempted?.correct).toBe(true);
});

test("context: token budget is enforced and trimming is reported", () => {
  const big = build(learner(), null, 2200);
  const small = build(learner(), null, 450);
  expect(small.budget.trimmed).toBe(true);
  expect(small.budget.usedTokens).toBeLessThan(big.budget.usedTokens);
  expect(small.excluded.some((e) => e.includes("trimmed"))).toBe(true);
  expect(small.context.lesson.title).toBeTruthy(); // essentials survive
});

test("context: unknown progress stays null, known progress is counted", () => {
  expect(build().context.progress.completedLessons).toBeNull();
  expect(build(learner({ completedLessonIds: ["lesson-1", "bogus"] })).context.progress.completedLessons).toBe(1);
});

test("context: goal role links only the skills the lesson teaches", () => {
  expect(build(learner(), "ai-analyst").context.goal?.links.map((l) => l.skill)).toEqual(["ai.c"]);
  expect(build(learner(), "unrelated-role").context.goal?.links).toEqual([]);
  expect(build(learner(), "does-not-exist").context.goal).toBeNull();
});

test("policy: missing prerequisite -> remediation first, foundation depth", () => {
  const p = planTeaching(build().context, "auto");
  expect(p.mode).toBe("recommend-revision");
  expect(p.depth).toBe("foundation");
  expect(p.remediation.map((s) => s.skill).sort()).toEqual(["ai.a", "ai.b"]);
  expect(p.reasons.join(" ")).toMatch(/Missing foundation/);
});

test("policy: a self-declared claim does not satisfy a prerequisite", () => {
  const p = planTeaching(build(learner({ evidence: [ev("ai.a", "self_declared", "learner"), ev("ai.b", "self_declared", "learner")] })).context, "auto");
  expect(p.remediation.length).toBe(2);
});

test("policy: no gaps and no signal -> check understanding", () => {
  const p = planTeaching(build(learner({ evidence: foundations })).context, "auto");
  expect(p.mode).toBe("check-understanding");
  expect(p.remediation).toEqual([]);
});

test("policy: wrong checkpoint answer -> explain incorrect", () => {
  const p = planTeaching(build(learner({ evidence: foundations, checkpointAttempts: [{ index: 1, selected: 3 }] })).context, "auto");
  expect(p.mode).toBe("explain-incorrect");
  expect(p.reasons.join(" ")).toMatch(/checkpoint 2/);
});

test("policy: repeated weakness -> another example at foundation depth", () => {
  const p = planTeaching(build(learner({ evidence: foundations, attemptSummary: [{ skill: "ai.c", correct: 1, total: 5 }] })).context, "auto");
  expect(p.mode).toBe("another-example");
  expect(p.depth).toBe("foundation");
});

test("policy: too few attempts is not treated as weakness", () => {
  const p = planTeaching(build(learner({ evidence: foundations, attemptSummary: [{ skill: "ai.c", correct: 0, total: 2 }] })).context, "auto");
  expect(p.depth).toBe("standard");
});

test("policy: strong performance -> go deeper at stretch depth", () => {
  const p = planTeaching(build(learner({ evidence: foundations, attemptSummary: [{ skill: "ai.c", correct: 9, total: 10 }] })).context, "auto");
  expect(p.mode).toBe("go-deeper");
  expect(p.depth).toBe("stretch");
});

test("policy: strong skill does not stretch a learner with a missing prerequisite", () => {
  const p = planTeaching(build(learner({ attemptSummary: [{ skill: "ai.c", correct: 9, total: 10 }] })).context, "auto");
  expect(p.depth).toBe("foundation");
});

test("policy: explicit mode is honoured and remediation is still attached", () => {
  const p = planTeaching(build().context, "simplify");
  expect(p.mode).toBe("simplify");
  expect(p.remediation.length).toBe(2);
});

test("policy: career framing only when the goal truly links to the lesson", () => {
  expect(planTeaching(build(learner({ evidence: foundations }), "ai-analyst").context, "auto").careerFraming?.roleName).toBe("AI Analyst");
  const none = planTeaching(build(learner({ evidence: foundations }), "unrelated-role").context, "simplify");
  expect(none.careerFraming).toBeNull();
  expect(none.reasons.join(" ")).toMatch(/no direct link/);
});
