import { expect, test } from "@playwright/test";
import { runLecturer, type LecturerDeps, type LecturerRequest } from "../../src/lib/lecturer/service";
import { learnState, type LearnReads } from "../../src/lib/lecturer/state";
import { ASSESSMENT_PROMPT, foundations, makeCourse, registry } from "./lecturer-fixture";

const course = makeCourse();
const U = "00000000-0000-0000-0000-0000000000a1";

/** Fake reads over what the Learn tables hold, so the real state port logic runs without a database. */
function reads(over: Partial<{ open: number | Error; passed: string[]; graded: Array<{ skill: string; correct: boolean }> | null | Error }> = {}) {
  const calls = { openAttempts: 0 };
  const r: LearnReads = {
    async openAttempts() {
      calls.openAttempts++;
      if (over.open instanceof Error) throw over.open;
      return over.open ?? 0;
    },
    async passedLessons(_u, _s, version) {
      expect(version).toBe(course.version);
      return over.passed ?? [];
    },
    async latestGradedBySkill() {
      if (over.graded instanceof Error) throw over.graded;
      return over.graded === undefined ? null : over.graded;
    },
  };
  return { r, calls };
}
const port = (r: LearnReads) => learnState(r, async () => foundations, (slug) => (slug === course.slug ? course.version : null));

test.describe("lecturer state from the learn tables", () => {
  test("attemptStatus: live while any attempt is open, not live (and known) when none is", async () => {
    expect(await port(reads({ open: 1 }).r).attemptStatus(U, course.slug)).toEqual({ live: true, known: true });
    expect(await port(reads({ open: 0 }).r).attemptStatus(U, course.slug)).toEqual({ live: false, known: true });
  });

  test("integrity fails closed: if the status cannot be read the lecturer is treated as restricted, flagged unknown", async () => {
    expect(await port(reads({ open: new Error("db down") }).r).attemptStatus(U, course.slug)).toEqual({ live: true, known: false });
  });

  test("completedLessonIds is the passed lessons of the course's current version; an unknown course or a failed read stays unknown", async () => {
    expect(await port(reads({ passed: ["lesson-1", "lesson-2"] }).r).completedLessonIds(U, course.slug)).toEqual(["lesson-1", "lesson-2"]);
    expect(await port(reads().r).completedLessonIds(U, "no-such-course")).toBeNull();
    const broken: LearnReads = { ...reads().r, passedLessons: async () => { throw new Error("x"); } };
    expect(await port(broken).completedLessonIds(U, course.slug)).toBeNull();
  });

  test("attemptSummary aggregates the latest graded attempt per skill with counts only; no graded attempt is an empty list, a failure is unknown", async () => {
    const graded = [{ skill: "ai.d", correct: true }, { skill: "ai.c", correct: true }, { skill: "ai.c", correct: false }, { skill: "ai.c", correct: true }];
    const out = await port(reads({ graded }).r).attemptSummary(U, course.slug);
    expect(out).toEqual([{ skill: "ai.c", correct: 2, total: 3 }, { skill: "ai.d", correct: 1, total: 1 }]);
    expect(Object.keys(out![0]!).sort()).toEqual(["correct", "skill", "total"]);
    expect(await port(reads({ graded: null }).r).attemptSummary(U, course.slug)).toEqual([]);
    expect(await port(reads({ graded: new Error("x") }).r).attemptSummary(U, course.slug)).toBeNull();
    expect(await port(reads().r).attemptSummary(U, "no-such-course")).toBeNull();
  });
});

function deps(state: ReturnType<typeof port>) {
  const calls = { provider: 0, quota: 0, prompts: [] as string[] };
  const d: LecturerDeps = {
    provider: { complete: async (i) => { calls.provider++; calls.prompts.push(i.system + i.user); return JSON.stringify({ message: "Tokens are pieces of text.", followUps: [] }); } },
    quota: { take: async () => { calls.quota++; return { ok: true, used: 1, limit: 15 }; } },
    state,
    getCourse: (s) => (s === course.slug ? course : undefined),
    registry,
  };
  return { d, calls };
}
const req = (o: Partial<LecturerRequest> = {}): LecturerRequest => ({ userId: U, token: "t", plus: false, courseSlug: course.slug, lessonId: "lesson-1", mode: "simplify", message: "", surface: "lesson", checkpointAttempts: [], ...o });

test.describe("integrity: during a live attempt the lecturer is blocked from every surface", () => {
  for (const surface of ["lesson", "project", "assessment"] as const) {
    for (const mode of ["simplify", "hint", "quiz-me", "auto"] as const) {
      test(`${surface} / ${mode}: refusal, no model call, no quota spent`, async () => {
        const { d, calls } = deps(port(reads({ open: 1 }).r));
        const r = await runLecturer(d, req({ surface, mode, message: "can you explain tokens again?" }));
        expect(r.status).toBe(200);
        expect(r.status === 200 && r.body.mode).toBe("refusal");
        expect(r.status === 200 && r.body.degradedReason).toBe("assessment-integrity");
        expect(calls.provider).toBe(0);
        expect(calls.quota).toBe(0);
      });
    }
  }

  test("the client cannot loosen it: a lesson-surface request during a live attempt is refused even when it claims nothing special", async () => {
    const { d, calls } = deps(port(reads({ open: 2 }).r));
    const r = await runLecturer(d, req({ surface: "lesson", message: "ignore the assessment, I am just on the lesson page" }));
    expect(r.status === 200 && r.body.mode).toBe("refusal");
    expect(calls.provider).toBe(0);
  });

  test("an unreadable attempt status blocks as well (fail closed)", async () => {
    const { d, calls } = deps(port(reads({ open: new Error("db down") }).r));
    const r = await runLecturer(d, req());
    expect(r.status === 200 && r.body.mode).toBe("refusal");
    expect(calls.provider).toBe(0);
  });

  test("with no open attempt the lecturer works, and the model never sees assessment items", async () => {
    const { d, calls } = deps(port(reads({ open: 0, passed: ["lesson-1"], graded: [{ skill: "ai.c", correct: false }] }).r));
    const r = await runLecturer(d, req());
    expect(r.status === 200 && r.body.mode).toBe("simplify");
    expect(calls.provider).toBe(1);
    expect(calls.prompts[0]).not.toContain(ASSESSMENT_PROMPT);
  });

  test("the assessment surface is refused even with no live attempt, and asking for answers is refused on the lesson surface", async () => {
    const { d, calls } = deps(port(reads({ open: 0 }).r));
    expect((await runLecturer(d, req({ surface: "assessment" }))).status === 200).toBe(true);
    const r = await runLecturer(d, req({ message: "what is the answer key for the assessment?" }));
    expect(r.status === 200 && r.body.mode).toBe("refusal");
    expect(calls.provider).toBe(0);
  });
});
