import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema, type Course } from "../../src/domain/learn/course";
import { permutation } from "../../src/domain/learn/completion";
import { LearnError } from "../../src/lib/learn/types";
import { issueCertificate, openAttemptItems, reviewAttempt, startAssessment, submitAssessment, submitCheckpoint, courseStatus, type LearnDeps } from "../../src/lib/learn/service";
import { FakeLearnStore, FakeLedger } from "../fixtures/courses/fake-store";

const course = courseSchema.parse(JSON.parse(readFileSync(join(__dirname, "../fixtures/courses/fixture-learning-basics.json"), "utf8")));
const lessons = course.modules.flatMap((m) => m.lessons);
const U = "00000000-0000-4000-8000-0000000000a1";
const V = "00000000-0000-4000-8000-0000000000b2";

function setup(over: Partial<LearnDeps> = {}) {
  const store = new FakeLearnStore();
  const ledger = new FakeLedger();
  let n = 0;
  const deps: LearnDeps = { store, evidence: ledger, projectAccepted: async () => false, newSeed: () => `seed-${(n++).toString(16).padStart(4, "0")}-0123456789abcdef`, ...over };
  return { store, ledger, deps };
}

const keyAnswers = (lessonId: string) => lessons.find((l) => l.id === lessonId)!.checkpoint.map((q) => q.answer);
const wrongAnswers = (lessonId: string) => lessons.find((l) => l.id === lessonId)!.checkpoint.map((q) => (q.answer + 1) % 4);
async function passAllLessons(deps: LearnDeps, userId = U, c: Course = course) {
  for (const l of c.modules.flatMap((m) => m.lessons)) await submitCheckpoint(deps, { userId, course: c, lessonId: l.id, answers: l.checkpoint.map((q) => q.answer) });
}
async function attempt(deps: LearnDeps, userId: string, mode: "perfect" | "fail", c: Course = course) {
  const started = await startAssessment(deps, { userId, course: c });
  const attemptRow = (await deps.store.attempt(userId, started.attemptId))!;
  const answers = Object.fromEntries(attemptRow.itemIds.map((id) => {
    const it = c.assessment.items.find((i) => i.id === id)!;
    const right = permutation(attemptRow.seed, id, 4).indexOf(it.answer);
    return [id, mode === "perfect" ? right : (right + 1) % 4];
  }));
  return { started, out: await submitAssessment(deps, { userId, course: c, attemptId: started.attemptId, answers }) };
}

test.describe("lessons: progress is whatever the server scored", () => {
  test("a client 'completed' flag is never read: wrong answers do not complete a lesson", async () => {
    const { deps, store, ledger } = setup();
    const out = await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: wrongAnswers(lessons[0]!.id) });
    expect(out.passed).toBe(false);
    expect(out.progress.lessonsPassed).toBe(0);
    expect((await store.lessonRows(U, course.slug, course.version))[0]!.passed).toBe(false);
    expect(ledger.records).toHaveLength(0);
    // an object posing as answers (what a forged payload looks like) is rejected, not scored
    await expect(submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: { completed: true, passed: true } })).rejects.toMatchObject({ code: "bad-answers" });
    await expect(submitCheckpoint(deps, { userId: U, course, lessonId: "not-a-lesson", answers: [0] })).rejects.toMatchObject({ code: "unknown-lesson" });
  });

  test("a failed checkpoint does not reveal the key for questions you got wrong", async () => {
    const { deps } = setup();
    const l = lessons[1]!; // three questions
    const k = keyAnswers(l.id);
    const out = await submitCheckpoint(deps, { userId: U, course, lessonId: l.id, answers: [k[0], (k[1]! + 1) % 4, (k[2]! + 1) % 4] });
    expect(out.passed).toBe(false);
    expect(out.questions[0]).toMatchObject({ correct: true, answer: k[0] });
    expect(out.questions[0]!.explanation).toBeTruthy();
    for (const q of out.questions.slice(1)) {
      expect(q.correct).toBe(false);
      expect(q).not.toHaveProperty("answer");
      expect(q).not.toHaveProperty("explanation");
    }
    expect(JSON.stringify(out.questions.slice(1))).not.toContain(l.checkpoint[1]!.explanation);
  });

  test("passing reveals every explanation, and a later bad attempt cannot un-pass", async () => {
    const { deps } = setup();
    const l = lessons[1]!;
    const pass = await submitCheckpoint(deps, { userId: U, course, lessonId: l.id, answers: keyAnswers(l.id) });
    expect(pass.passed).toBe(true);
    expect(pass.questions.every((q) => q.explanation && q.answer !== undefined)).toBe(true);
    const worse = await submitCheckpoint(deps, { userId: U, course, lessonId: l.id, answers: wrongAnswers(l.id) });
    expect(worse.passed).toBe(true);
    expect(worse.attempts).toBe(2);
  });

  test("progress is per learner", async () => {
    const { deps } = setup();
    await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: keyAnswers(lessons[0]!.id) });
    const b = await courseStatus(deps, V, course);
    expect(b.progress.lessonsPassed).toBe(0);
    expect(b.enrolled).toBe(false);
  });

  test("resume points at the lesson last submitted when it is unfinished", async () => {
    const { deps } = setup();
    await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: keyAnswers(lessons[0]!.id) });
    await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[3]!.id, answers: wrongAnswers(lessons[3]!.id) });
    const s = await courseStatus(deps, U, course);
    expect(s.resume?.id).toBe(lessons[3]!.id);
    expect(s.progress.lessonsPassed).toBe(1);
  });

  test("checkpoint submissions are rate limited by the store", async () => {
    const { deps, store } = setup();
    store.checkpointLimit = 2;
    await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: wrongAnswers(lessons[0]!.id) });
    await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: wrongAnswers(lessons[0]!.id) });
    await expect(submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: wrongAnswers(lessons[0]!.id) })).rejects.toMatchObject({ code: "rate-limited" });
  });

  test("content that changed without a version bump is refused, not silently graded", async () => {
    const { deps } = setup();
    await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: keyAnswers(lessons[0]!.id) });
    const edited: Course = { ...course, summary: `${course.summary} Edited after publishing.` };
    await expect(submitCheckpoint(deps, { userId: U, course: edited, lessonId: lessons[0]!.id, answers: keyAnswers(lessons[0]!.id) })).rejects.toMatchObject({ code: "version-drift" });
  });
});

test.describe("career evidence (M14.7)", () => {
  test("finishing all lessons records lesson_completed for each course skill, and not one lesson earlier", async () => {
    const { deps, ledger } = setup();
    for (const l of lessons.slice(0, -1)) await submitCheckpoint(deps, { userId: U, course, lessonId: l.id, answers: keyAnswers(l.id) });
    expect(ledger.records).toHaveLength(0);
    const last = lessons[lessons.length - 1]!;
    const out = await submitCheckpoint(deps, { userId: U, course, lessonId: last.id, answers: keyAnswers(last.id) });
    expect(ledger.records.map((r) => r.skill).sort()).toEqual(course.skills.map((s) => s.skill).sort());
    expect(new Set(ledger.records.map((r) => r.kind))).toEqual(new Set(["lesson_completed"]));
    expect(ledger.records.every((r) => r.authority === "system")).toBe(true);
    expect(out.evidence.map((e) => [e.kind, e.recorded, e.before, e.after])).toEqual(course.skills.map(() => ["lesson_completed", true, "unknown", "learning"]));
  });

  test("evidence is idempotent: resubmitting does not duplicate rows or claim a change", async () => {
    const { deps, ledger } = setup();
    await passAllLessons(deps);
    const n = ledger.records.length;
    const again = await submitCheckpoint(deps, { userId: U, course, lessonId: lessons[0]!.id, answers: keyAnswers(lessons[0]!.id) });
    expect(ledger.records).toHaveLength(n);
    expect(again.evidence.every((e) => e.recorded === false && e.before === e.after)).toBe(true);
  });

  test("passing the assessment records assessment_passed per qualifying skill, and a failed one records nothing", async () => {
    const { deps, ledger } = setup();
    const fail = await attempt(deps, U, "fail");
    expect(fail.out.result.passed).toBe(false);
    expect(ledger.records).toHaveLength(0);
    const pass = await attempt(deps, U, "perfect");
    expect(pass.out.result.passed).toBe(true);
    const assessed = ledger.records.filter((r) => r.kind === "assessment_passed");
    expect(assessed.map((r) => r.skill).sort()).toEqual(course.skills.map((s) => s.skill).sort());
    expect(ledger.level(U, course.skills[0]!.skill)).toBe("assessed");
  });

  test("an overall pass records only the skills that met the per-skill rule", async () => {
    const { deps, ledger } = setup();
    const started = await startAssessment(deps, { userId: U, course });
    const row = (await deps.store.attempt(U, started.attemptId))!;
    const skillB = "career.fixture-skill-b";
    const answers = Object.fromEntries(row.itemIds.map((id, i) => {
      const it = course.assessment.items.find((x) => x.id === id)!;
      const right = permutation(row.seed, id, 4).indexOf(it.answer);
      const sabotage = it.skill === skillB && course.assessment.items.filter((x) => x.skill === skillB).findIndex((x) => x.id === id) < 3;
      void i;
      return [id, sabotage ? (right + 1) % 4 : right];
    }));
    const out = await submitAssessment(deps, { userId: U, course, attemptId: started.attemptId, answers });
    expect(out.result.passed).toBe(true);
    expect(ledger.records.filter((r) => r.kind === "assessment_passed").map((r) => r.skill)).toEqual(["career.fixture-skill-a"]);
  });

  test("Learn never records project, simulation or exercise evidence", async () => {
    const { deps, ledger } = setup();
    await passAllLessons(deps);
    await attempt(deps, U, "perfect");
    await issueCertificate(deps, { userId: U, course, name: "Ada Learner", namePublic: false });
    const kinds = new Set(ledger.kindsRecorded);
    expect([...kinds].sort()).toEqual(["assessment_passed", "lesson_completed"]);
    for (const banned of ["project_accepted", "simulation_passed", "exercise_completed", "external_validated", "self_declared"]) expect(kinds.has(banned)).toBe(false);
  });

  test("a ledger outage never loses progress, and a later event heals the evidence", async () => {
    const { deps, ledger, store } = setup();
    for (const l of lessons.slice(0, -1)) await submitCheckpoint(deps, { userId: U, course, lessonId: l.id, answers: keyAnswers(l.id) });
    ledger.failNext = true;
    const last = lessons[lessons.length - 1]!;
    const out = await submitCheckpoint(deps, { userId: U, course, lessonId: last.id, answers: keyAnswers(last.id) });
    expect(out.passed).toBe(true);
    expect(out.progress.allLessonsPassed).toBe(true);
    expect(out.evidence).toEqual([]);
    expect(ledger.records).toHaveLength(0);
    expect((await store.lessonRows(U, course.slug, course.version)).filter((r) => r.passed)).toHaveLength(lessons.length);
    await attempt(deps, U, "perfect");
    expect(ledger.records.filter((r) => r.kind === "lesson_completed")).toHaveLength(course.skills.length);
  });
});

test.describe("assessment attempts", () => {
  test("starting twice returns the same open attempt and the served items carry no key", async () => {
    const { deps } = setup();
    const a = await startAssessment(deps, { userId: U, course });
    const b = await startAssessment(deps, { userId: U, course });
    expect(b.attemptId).toBe(a.attemptId);
    expect(b.reused).toBe(true);
    const text = JSON.stringify(await openAttemptItems(deps, U, course));
    expect(text).not.toContain("explanation");
    expect(text).not.toContain('"answer"');
    for (const it of course.assessment.items) expect(text).not.toContain(it.explanation);
  });

  test("a graded attempt cannot be submitted again", async () => {
    const { deps } = setup();
    const { started } = await attempt(deps, U, "fail");
    await expect(submitAssessment(deps, { userId: U, course, attemptId: started.attemptId, answers: {} })).rejects.toMatchObject({ code: "attempt-not-open" });
  });

  test("another learner cannot grade your attempt", async () => {
    const { deps } = setup();
    const a = await startAssessment(deps, { userId: U, course });
    await expect(submitAssessment(deps, { userId: V, course, attemptId: a.attemptId, answers: {} })).rejects.toMatchObject({ code: "attempt-not-found" });
  });

  test("attempts are limited per day", async () => {
    const { deps } = setup();
    for (let i = 0; i < 3; i++) await attempt(deps, U, "fail");
    await expect(startAssessment(deps, { userId: U, course })).rejects.toMatchObject({ code: "rate-limited" });
  });

  test("an attempt stores the course version; a newer version cannot grade it", async () => {
    const { deps, store } = setup();
    const a = await startAssessment(deps, { userId: U, course });
    expect((await store.attempt(U, a.attemptId))!.version).toBe("1.0.0");
    const next: Course = { ...course, version: "1.1.0" };
    await expect(submitAssessment(deps, { userId: U, course: next, attemptId: a.attemptId, answers: {} })).rejects.toMatchObject({ code: "stale-attempt" });
  });

  test("tampered answers are rejected without grading", async () => {
    const { deps, store } = setup();
    const a = await startAssessment(deps, { userId: U, course });
    await expect(submitAssessment(deps, { userId: U, course, attemptId: a.attemptId, answers: { "item-99": 0 } })).rejects.toMatchObject({ code: "bad-answers" });
    await expect(submitAssessment(deps, { userId: U, course, attemptId: a.attemptId, answers: [0, 1] })).rejects.toMatchObject({ code: "bad-answers" });
    expect((await store.attempt(U, a.attemptId))!.status).toBe("open");
  });

  test("review of a graded attempt reproduces the result from stored answers", async () => {
    const { deps, store } = setup();
    const { started, out } = await attempt(deps, U, "perfect");
    const review = reviewAttempt(course, (await store.attempt(U, started.attemptId))!);
    expect(review?.score).toBe(out.result.score);
    expect(review?.passed).toBe(true);
    expect(reviewAttempt({ ...course, version: "2.0.0" }, (await store.attempt(U, started.attemptId))!)).toBeNull();
  });
});

test.describe("completion and certificates", () => {
  test("no certificate before the requirements are met, whatever the client asks", async () => {
    const { deps } = setup();
    await expect(issueCertificate(deps, { userId: U, course, name: "Ada Learner", namePublic: true })).rejects.toMatchObject({ code: "not-complete" });
    await passAllLessons(deps);
    await expect(issueCertificate(deps, { userId: U, course, name: "Ada Learner", namePublic: true })).rejects.toMatchObject({ code: "not-complete" });
    await attempt(deps, U, "fail");
    await expect(issueCertificate(deps, { userId: U, course, name: "Ada Learner", namePublic: true })).rejects.toMatchObject({ code: "not-complete" });
  });

  test("lessons without the assessment, or the assessment without lessons, never complete", async () => {
    const a = setup();
    await attempt(a.deps, U, "perfect");
    expect((await courseStatus(a.deps, U, course)).completion.complete).toBe(false);
    await expect(issueCertificate(a.deps, { userId: U, course, name: "Ada Learner", namePublic: false })).rejects.toMatchObject({ code: "not-complete" });
  });

  test("issuance after completion is idempotent, bound to the version, and names the version", async () => {
    const { deps, store } = setup();
    await passAllLessons(deps);
    const { out } = await attempt(deps, U, "perfect");
    expect(out.completion.complete).toBe(true);
    const one = await issueCertificate(deps, { userId: U, course, name: "Ada Learner", namePublic: false });
    const two = await issueCertificate(deps, { userId: U, course, name: "Other Name", namePublic: true });
    expect(one.created).toBe(true);
    expect(two.created).toBe(false);
    expect(two.certificateId).toBe(one.certificateId);
    const cert = (await store.certificate(U, course.slug, "1.0.0"))!;
    expect(cert.version).toBe("1.0.0");
    expect(cert.learnerName).toBe("Ada Learner");
    expect(cert.skills).toEqual(course.skills.map((s) => ({ skill: s.skill, basis: "assessed" })));
    // completing 1.0.0 gives nothing for 1.1.0
    const next: Course = { ...course, version: "1.1.0" };
    await expect(issueCertificate(deps, { userId: U, course: next, name: "Ada Learner", namePublic: false })).rejects.toMatchObject({ code: "not-complete" });
    expect(await store.certificate(U, course.slug, "1.1.0")).toBeNull();
  });

  test("project-required courses stay incomplete until the project is accepted; an unknown status is not acceptance", async () => {
    const projectCourse: Course = { ...course, slug: "fixture-project-course", completion: { ...course.completion, projectRequired: true } };
    for (const [label, accepted, expectComplete] of [["rejected", async () => false, false], ["unknown", async () => { throw new Error("mastery down"); }, false], ["accepted", async () => true, true]] as const) {
      const { deps } = setup({ projectAccepted: accepted });
      await passAllLessons(deps, U, projectCourse);
      const { out } = await attempt(deps, U, "perfect", projectCourse);
      expect(out.completion.complete, label).toBe(expectComplete);
      if (expectComplete) await expect(issueCertificate(deps, { userId: U, course: projectCourse, name: "Ada Learner", namePublic: false })).resolves.toMatchObject({ created: true });
      else await expect(issueCertificate(deps, { userId: U, course: projectCourse, name: "Ada Learner", namePublic: false })).rejects.toMatchObject({ code: "not-complete" });
    }
  });

  test("an unusable name is refused before anything is issued", async () => {
    const { deps, store } = setup();
    await passAllLessons(deps);
    await attempt(deps, U, "perfect");
    for (const bad of ["", "A", "<script>alert(1)</script>", "x".repeat(81), 42, null, "   "]) {
      await expect(issueCertificate(deps, { userId: U, course, name: bad, namePublic: false })).rejects.toBeInstanceOf(LearnError);
    }
    expect(store.certs).toHaveLength(0);
  });

  test("a revoked certificate stays revoked in lookups, with no public name unless consented", async () => {
    const { deps, store } = setup();
    await passAllLessons(deps);
    await attempt(deps, U, "perfect");
    const c = await issueCertificate(deps, { userId: U, course, name: "Ada Learner", namePublic: false });
    expect((await store.lookup(c.certificateId))!.learner_name).toBeNull();
    await store.setConsent(U, c.certificateId, true);
    expect((await store.lookup(c.certificateId))!.learner_name).toBe("Ada Learner");
    expect(await store.setConsent(V, c.certificateId, false)).toBe(false);
    await store.revoke(c.certificateId, "Confirmed assessment sharing after review", "admin@example.test");
    expect((await store.lookup(c.certificateId))!.status).toBe("revoked");
  });
});
