import { expect, test } from "@playwright/test";
import { completeSession, getSession, LaunchError, LIMITS, progressFor, startSession, submitAnswer, type InterviewDeps } from "../../src/lib/launch/interview-service";
import { memoryLaunchStore } from "../../src/lib/launch/memory-store";
import { loadInterviews } from "../../src/lib/launch/interviews";
import type { InterviewFeedbackProvider } from "../../src/domain/launch";

const { sets } = loadInterviews({ fresh: true });
const A = "00000000-0000-0000-0000-00000000aaa1";
const B = "00000000-0000-0000-0000-00000000bbb2";

let clock = Date.parse("2026-10-25T09:00:00Z");
const tick = (ms = 3600_000) => (clock += ms);
function deps(ai: InterviewFeedbackProvider | null = null): InterviewDeps & { store: ReturnType<typeof memoryLaunchStore> } {
  const store = memoryLaunchStore({ now: () => new Date(clock) });
  return { store, sets: () => sets, ai, now: () => new Date(clock) };
}

const GOOD = `Last semester I was part of a four person team building a timetable app for our department. Nobody had agreed who would test it before the demo, so I took that on. My task was to make sure it worked for real students, not just us. I wrote a list of twelve checks, recruited five classmates, watched them use it and logged every failure in a spreadsheet. As a result we fixed seven bugs before the demo, and the lecturers could book rooms without help. Because of that I now add a testing step to every project from the first week.`;

const expectCode = async (p: Promise<unknown>, code: LaunchError["code"]) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(LaunchError);
    expect((e as LaunchError).code).toBe(code);
    return;
  }
  throw new Error(`expected LaunchError ${code}`);
};

test.describe("interview service", () => {
  test("a role session is planned on the server from the role's requirements; the learner sees prompts, never rubrics", async () => {
    const d = deps();
    const s = await startSession(d, A, { roleId: "rag-engineer" });
    expect(s.total).toBe(6);
    expect(s.questions.every((q) => q.prompt.length > 30 && q.reason.length > 10)).toBe(true);
    const text = JSON.stringify(s);
    expect(text).not.toMatch(/redFlags|strongAnswerDemonstrates|markers|rubric/);
    expect(s.roleName).toBe("RAG Engineer");
    expect(s.questions.filter((q) => q.setId === "behavioural-interview").length).toBe(2);
  });

  test("a client cannot choose questions, mix a role with a set, or start for an unknown role", async () => {
    const d = deps();
    await expectCode(startSession(d, A, { roleId: "rag-engineer", set: "behavioural" }), "bad_input");
    await expectCode(startSession(d, A, {}), "bad_input");
    await expectCode(startSession(d, A, { roleId: "not-a-role" }), "bad_input");
    await expectCode(startSession(d, A, { roleId: "rag-engineer", opportunitySlug: "../etc/passwd" }), "bad_input");
    const s = await startSession(d, A, { set: "scholarship", count: 99 });
    expect(s.total).toBeLessThanOrEqual(LIMITS.maxQuestions);
  });

  test("answering stores the response and a deterministic evaluation computed on the server; the reveal comes only after", async () => {
    const d = deps();
    const s = await startSession(d, A, { set: "behavioural", count: 3 });
    const q = s.questions.find((x) => x.id === "behavioural-01") ?? s.questions[0]!;
    const out = await submitAnswer(d, A, s.id, { questionId: q.id, answer: GOOD, durationSeconds: 95 });
    expect(out.evaluation.score).toBeGreaterThan(0);
    expect(out.evaluation.note).toContain("not evidence of skill");
    expect(out.reveal.redFlags.length).toBeGreaterThan(1);
    expect(out.ai).toBeNull();
    const dump = d.store.dump();
    expect(dump.responses.length).toBe(1);
    expect(dump.evaluations.map((e) => e.evaluator)).toEqual(["deterministic"]);
    expect(dump.responses[0]!.wordCount).toBe(out.evaluation.structure.words);
  });

  test("scores and evidence cannot be supplied by the client: extra body fields are ignored", async () => {
    const d = deps();
    const s = await startSession(d, A, { set: "behavioural", count: 3 });
    const q = s.questions[0]!;
    const forged = { questionId: q.id, answer: "I helped.", score: 1, band: "thorough", level: "demonstrated", evidence: { kind: "assessment_passed" } } as never;
    const out = await submitAnswer(d, A, s.id, forged);
    expect(out.evaluation.score).toBeLessThanOrEqual(0.35);
    expect(d.store.dump().evaluations[0]!.score).toBe(out.evaluation.score);
  });

  test("IDOR: another learner can neither read, answer nor complete a session, and gets the same error as for a missing one", async () => {
    const d = deps();
    const s = await startSession(d, A, { set: "behavioural", count: 3 });
    const q = s.questions[0]!;
    await submitAnswer(d, A, s.id, { questionId: q.id, answer: GOOD });
    await expectCode(getSession(d, B, s.id), "not_found");
    await expectCode(submitAnswer(d, B, s.id, { questionId: q.id, answer: GOOD }), "not_found");
    await expectCode(completeSession(d, B, s.id), "not_found");
    await expectCode(getSession(d, A, "00000000-0000-0000-0000-000000000000"), "not_found");
    await expectCode(getSession(d, A, "../../etc/passwd"), "not_found");
    await expectCode(getSession(d, A, { $ne: "" } as never), "not_found");
    // and B's own progress shows none of A's practice
    expect((await progressFor(d, B)).trends).toEqual([]);
    expect((await progressFor(d, A)).trends.length).toBeGreaterThan(0);
  });

  test("a question outside the stored plan, a repeat answer, an empty answer and an oversized answer are all refused", async () => {
    const d = deps();
    const s = await startSession(d, A, { roleId: "ai-agent-engineer", count: 4 });
    const planned = s.questions[0]!;
    await expectCode(submitAnswer(d, A, s.id, { questionId: "ai-evaluation-analyst-01", answer: GOOD }), "bad_input");
    await expectCode(submitAnswer(d, A, s.id, { questionId: planned.id, answer: "   " }), "bad_input");
    await expectCode(submitAnswer(d, A, s.id, { questionId: planned.id, answer: "x".repeat(LIMITS.maxAnswerChars + 1) }), "bad_input");
    await expectCode(submitAnswer(d, A, s.id, { questionId: planned.id, answer: 42 }), "bad_input");
    await expectCode(submitAnswer(d, A, s.id, { questionId: 7, answer: "x" }), "bad_input");
    await submitAnswer(d, A, s.id, { questionId: planned.id, answer: GOOD });
    await expectCode(submitAnswer(d, A, s.id, { questionId: planned.id, answer: GOOD }), "conflict");
    expect(d.store.dump().responses.length).toBe(1);
  });

  test("finishing needs an answer, a finished session accepts nothing more, and completion is idempotent", async () => {
    const d = deps();
    const s = await startSession(d, A, { set: "behavioural", count: 3 });
    await expectCode(completeSession(d, A, s.id), "blocked");
    await submitAnswer(d, A, s.id, { questionId: s.questions[0]!.id, answer: GOOD });
    const done = await completeSession(d, A, s.id);
    expect(done.session.status).toBe("completed");
    expect(done.coverage).not.toBeNull();
    expect((await completeSession(d, A, s.id)).session.status).toBe("completed");
    await expectCode(submitAnswer(d, A, s.id, { questionId: s.questions[1]!.id, answer: GOOD }), "blocked");
  });

  test("coverage of a session with no scored answers is unknown, not zero", async () => {
    const d = deps();
    const s = await startSession(d, A, { set: "behavioural", count: 3 });
    const summary = await getSession(d, A, s.id);
    expect(summary.coverage).toBeNull();
    expect(summary.byCompetency).toEqual([]);
  });

  test("daily limits on sessions and answers", async () => {
    const d = deps();
    for (let i = 0; i < LIMITS.sessionsPerDay; i++) await startSession(d, A, { set: "behavioural", count: 1 });
    await expectCode(startSession(d, A, { set: "behavioural", count: 1 }), "rate_limited");
    // another learner is unaffected
    await startSession(d, B, { set: "behavioural", count: 1 });
    // a day later the limit has passed
    tick(25 * 3600_000);
    await startSession(d, A, { set: "behavioural", count: 1 });
  });

  test("optional AI feedback is stored as advisory advice, carries no score, and a throwing provider does not fail the answer", async () => {
    const provider: InterviewFeedbackProvider = { id: "fake", feedback: async () => ({ strengths: ["You named a concrete result with a number."], improvements: ["Say what you personally did first."], tip: "Open with the result.", score: 100, level: "demonstrated" }) };
    const d = deps(provider);
    const s = await startSession(d, A, { set: "behavioural", count: 3 });
    const out = await submitAnswer(d, A, s.id, { questionId: s.questions[0]!.id, answer: GOOD, aiFeedback: true });
    expect(out.ai?.provider).toBe("fake");
    expect(Object.keys(out.ai!.feedback).sort()).toEqual(["improvements", "strengths", "tip"]);
    const ai = d.store.dump().evaluations.find((e) => e.evaluator === "ai_feedback")!;
    expect(ai.score).toBeNull();
    expect(ai.band).toBeNull();
    // the number the learner sees is the deterministic one
    expect(out.evaluation.score).toBe(d.store.dump().evaluations.find((e) => e.evaluator === "deterministic")!.score);

    const broken = deps({ id: "boom", feedback: async () => { throw new Error("down"); } });
    const s2 = await startSession(broken, A, { set: "behavioural", count: 3 });
    const out2 = await submitAnswer(broken, A, s2.id, { questionId: s2.questions[0]!.id, answer: GOOD, aiFeedback: true });
    expect(out2.ai).toBeNull();
    expect(out2.evaluation.score).toBeGreaterThan(0);

    // AI is only used when asked for and configured
    const unasked = await startSession(d, B, { set: "behavioural", count: 3 });
    expect((await submitAnswer(d, B, unasked.id, { questionId: unasked.questions[0]!.id, answer: GOOD })).ai).toBeNull();
    const noProvider = deps(null);
    const s3 = await startSession(noProvider, A, { set: "behavioural", count: 3 });
    expect((await submitAnswer(noProvider, A, s3.id, { questionId: s3.questions[0]!.id, answer: GOOD, aiFeedback: true })).ai).toBeNull();
  });

  test("improvement over time: later, fuller answers raise the competency trend, computed from deterministic scores only", async () => {
    const d = deps({ id: "fake", feedback: async () => ({ tip: "A tip about saying it out loud." }) });
    const thin = "I helped my team and it went well. We worked hard on it together for many weeks and in the end we finished the work as planned.";
    const session = async (answer: string, ai = false) => {
      tick();
      const s = await startSession(d, A, { set: "behavioural", count: 9 });
      for (const q of s.questions) await submitAnswer(d, A, s.id, { questionId: q.id, answer, aiFeedback: ai });
      await completeSession(d, A, s.id);
    };
    await session(thin);
    await session(thin);
    const before = await progressFor(d, A);
    expect(before.state.sessions).toBe(2);
    expect(before.trends.length).toBe(9);
    expect(before.trends.every((t) => t.latest !== null && t.latest <= 0.5 && t.weak)).toBe(true);
    for (let i = 0; i < 3; i++) await session(GOOD, true);
    const after = await progressFor(d, A);
    expect(after.state.sessions).toBe(5);
    expect(after.recentSessions.length).toBe(5);
    expect(after.trends.length).toBe(9);
    expect(after.trends.filter((t) => t.direction === "improving").length).toBeGreaterThanOrEqual(7);
    expect(after.trends.every((t) => (t.latest ?? 0) > 0.5 === !t.weak)).toBe(true);
    // AI rows never become points: no AI row has a number
    expect(d.store.dump().evaluations.filter((e) => e.evaluator === "ai_feedback" && e.score !== null)).toEqual([]);
    expect(d.store.dump().evaluations.some((e) => e.evaluator === "ai_feedback")).toBe(true);
  });

  test("the service has no way to write skill evidence: the store port exposes nothing for it", () => {
    const d = deps();
    expect(Object.keys(d.store).filter((k) => /evidence|skill|level/i.test(k))).toEqual([]);
  });
});
