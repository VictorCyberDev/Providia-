import { expect, test } from "@playwright/test";
import type { EvidenceRecord } from "../../src/domain/career/types";
import { permutation } from "../../src/domain/learn/completion";
import { evidenceStates } from "../../src/domain/mastery/states";
import { fire } from "../../src/lib/bridge/hooks";
import { registerEvidenceHooks, unregisterEvidenceHooks } from "../../src/lib/bridge/register";
import { makeLedgerRecorder } from "../../src/lib/learn/career-hook";
import { courseStatus, issueCertificate, startAssessment, submitAssessment, submitCheckpoint, type LearnDeps } from "../../src/lib/learn/service";
import type { PassportEvidenceItem } from "../../src/lib/intel/passport";
import { submitCourseWork } from "../../src/lib/mastery/course";
import { proofPassportItems } from "../../src/lib/mastery/passport";
import { reviewSubmission } from "../../src/lib/mastery/service";
import { fakeJudge, scoresAll, testDeps } from "../../src/lib/mastery/testing";
import { FakeLearnStore, FakeLedger } from "../fixtures/courses/fake-store";
import { acceptedProject, courseWith, lookupOf, projectBody, taskOf } from "./bridge-fixture";

const U = "00000000-0000-4000-8000-0000000000a1";
const ADMIN = "00000000-0000-4000-8000-0000000000c3";
const course = courseWith({ projectRequired: true });
const lessons = course.modules.flatMap((m) => m.lessons);

/** The real seam: Learn's project status is answered by what the mastery store holds (the same rule the learn_accepted_projects view applies). */
function world() {
  const m = testDeps(fakeJudge(scoresAll(0.9)));
  const store = new FakeLearnStore();
  const ledger = new FakeLedger();
  let n = 0;
  const learn: LearnDeps = {
    store,
    evidence: ledger,
    projectAccepted: async (u, s, v) => acceptedProject(m.store, u, s, v),
    newSeed: () => `seed-${(n++).toString(16).padStart(4, "0")}-0123456789abcdef`,
  };
  return { m, store, ledger, learn };
}

async function passLessons(learn: LearnDeps) {
  for (const l of lessons) await submitCheckpoint(learn, { userId: U, course, lessonId: l.id, answers: l.checkpoint.map((q) => q.answer) });
}
async function passAssessment(learn: LearnDeps) {
  const started = await startAssessment(learn, { userId: U, course });
  const row = (await learn.store.attempt(U, started.attemptId))!;
  const answers = Object.fromEntries(row.itemIds.map((id) => [id, permutation(row.seed, id, 4).indexOf(course.assessment.items.find((i) => i.id === id)!.answer)]));
  return submitAssessment(learn, { userId: U, course, attemptId: started.attemptId, answers });
}
const submitProject = (w: ReturnType<typeof world>) =>
  submitCourseWork(w.m.deps, { userId: U, kind: "course_project", courseSlug: course.slug, content: projectBody(course), enrolled: async (u, s, v) => (await w.store.enrollment(u, s, v)) !== null }, lookupOf(course));

test.describe("certificate flow across learn, mastery and the ledger", () => {
  test("a project-required course stays incomplete until the project is accepted by a person, then completes and certifies", async () => {
    const w = world();
    await passLessons(w.learn);
    const out = await passAssessment(w.learn);
    expect(out.completion).toEqual({ complete: false, certificateEligible: false });
    let st = await courseStatus(w.learn, U, course);
    expect(st.completion.requirements.find((r) => r.key === "project")?.met).toBe(false);
    await expect(issueCertificate(w.learn, { userId: U, course, name: "Ada Learner", namePublic: false })).rejects.toMatchObject({ code: "not-complete" });

    // submit: structural checks pass and the AI proposes well, which is still only a proposal -> waiting for a person
    const v = await submitProject(w);
    expect(v.outcome).toBe("pending_review");
    st = await courseStatus(w.learn, U, course);
    expect(st.projectAccepted).toBe(false);
    expect(st.completion.complete).toBe(false);
    await expect(issueCertificate(w.learn, { userId: U, course, name: "Ada Learner", namePublic: false })).rejects.toMatchObject({ code: "not-complete" });

    // a person accepts it
    const task = taskOf(course);
    await reviewSubmission(w.m.deps, task, { reviewerId: ADMIN, submissionId: v.submissionId, decision: "approve", scores: Object.fromEntries(task.rubric.judged.map((j) => [j.id, 0.85])) });
    st = await courseStatus(w.learn, U, course);
    expect(st.projectAccepted).toBe(true);
    expect(st.completion.complete).toBe(true);
    const cert = await issueCertificate(w.learn, { userId: U, course, name: "Ada Learner", namePublic: false });
    expect(cert.created).toBe(true);
    expect((await issueCertificate(w.learn, { userId: U, course, name: "Ada Learner", namePublic: false })).created).toBe(false);
  });

  test("acceptance for one version does not complete another: the new version starts incomplete", async () => {
    const w = world();
    await passLessons(w.learn);
    await passAssessment(w.learn);
    const v = await submitProject(w);
    const task = taskOf(course);
    await reviewSubmission(w.m.deps, task, { reviewerId: ADMIN, submissionId: v.submissionId, decision: "approve", scores: Object.fromEntries(task.rubric.judged.map((j) => [j.id, 0.85])) });
    expect(acceptedProject(w.m.store, U, course.slug, "1.0.0")).toBe(true);
    expect(await w.learn.projectAccepted(U, course.slug, "1.1.0")).toBe(false);
  });

  test("a project that is not required does not wait for one", async () => {
    const w = world();
    const optional = courseWith({ projectRequired: false });
    for (const l of optional.modules.flatMap((m) => m.lessons)) await submitCheckpoint(w.learn, { userId: U, course: optional, lessonId: l.id, answers: l.checkpoint.map((q) => q.answer) });
    const started = await startAssessment(w.learn, { userId: U, course: optional });
    const row = (await w.learn.store.attempt(U, started.attemptId))!;
    const answers = Object.fromEntries(row.itemIds.map((id) => [id, permutation(row.seed, id, 4).indexOf(optional.assessment.items.find((i) => i.id === id)!.answer)]));
    const out = await submitAssessment(w.learn, { userId: U, course: optional, attemptId: started.attemptId, answers });
    expect(out.completion.complete).toBe(true);
  });

  test("the ledger ends up with distinct, non-collapsing states: learning, assessment and project are three different facts", async () => {
    const w = world();
    await passLessons(w.learn);
    await passAssessment(w.learn);
    const v = await submitProject(w);
    const task = taskOf(course);
    await reviewSubmission(w.m.deps, task, { reviewerId: ADMIN, submissionId: v.submissionId, decision: "approve", scores: Object.fromEntries(task.rubric.judged.map((j) => [j.id, 0.85])) });
    const records: EvidenceRecord[] = [
      ...w.ledger.records.map((r) => ({ id: r.id, skill: r.skill, kind: r.kind, authority: r.authority, at: r.at, sourceRef: r.sourceRef })),
      ...w.m.evidence.rows.map((r) => ({ id: `m${r.id}`, skill: r.skill, kind: r.kind, authority: r.authority, at: "2026-10-25T00:00:00Z", sourceRef: r.sourceRef })),
    ];
    const a = evidenceStates(records).find((s) => s.skill === "career.fixture-skill-a")!;
    expect(a.states).toEqual(["course-completed", "assessed", "project-demonstrated"]);
    expect(a.strongest).toBe("project-demonstrated");
    // project evidence is reviewer-authority, written once per skill
    expect(w.m.evidence.rows.filter((r) => r.kind === "project_accepted" && r.authority === "reviewer")).toHaveLength(2);
  });
});

test.describe("one hook for every way evidence changes", () => {
  test("Learn's ledger recorder fires the learn channel only for skills that gained a NEW row, and a replay fires nothing", async () => {
    const seen: Array<[string, string[]]> = [];
    const written = new Set<string>();
    const rec = makeLedgerRecorder({
      load: async () => [],
      write: async (i) => {
        const k = `${i.skill}|${i.kind}|${i.sourceRef}`;
        if (written.has(k)) return false;
        written.add(k);
        return true;
      },
      changed: async (u, s) => void seen.push([u, s]),
    });
    const intents = [{ skill: "ai.a", kind: "lesson_completed" as const, sourceRef: "learn:x@1.0.0:lessons", courseSlug: "x", courseVersion: "1.0.0" }, { skill: "ai.b", kind: "lesson_completed" as const, sourceRef: "learn:x@1.0.0:lessons", courseSlug: "x", courseVersion: "1.0.0" }];
    await rec.record(U, intents);
    await rec.record(U, intents);
    expect(seen).toEqual([[U, ["ai.a", "ai.b"]]]);
  });

  test("a failing listener never breaks the evidence write and never stops other listeners", async () => {
    const seen: string[] = [];
    const rec = makeLedgerRecorder({ load: async () => [], write: async () => true, changed: (u, s) => fire("learn", u, s) });
    unregisterEvidenceHooks();
    registerEvidenceHooks({ onLearnEvidenceChanged: () => { throw new Error("listener bug"); } });
    const { subscribe } = await import("../../src/lib/bridge/hooks");
    const off = subscribe("learn", (u) => void seen.push(u));
    const out = await rec.record(U, [{ skill: "ai.a", kind: "lesson_completed", sourceRef: "s", courseSlug: "x", courseVersion: "1.0.0" }]);
    expect(out.map((c) => c.recorded)).toEqual([true]);
    expect(seen).toEqual([U]);
    off();
    unregisterEvidenceHooks();
  });

  test("registerEvidenceHooks is idempotent: the same listener registered twice fires once; a different one replaces it", async () => {
    unregisterEvidenceHooks();
    const a: string[] = [];
    const b: string[] = [];
    const la = (u: string, s: string[]) => void a.push(`${u}:${s.join(",")}`);
    const lb = (u: string, s: string[]) => void b.push(`${u}:${s.join(",")}`);
    registerEvidenceHooks({ onEvidenceChanged: la });
    registerEvidenceHooks({ onEvidenceChanged: la });
    await fire("mastery", U, ["ai.a"]);
    await fire("learn", U, ["ai.b"]);
    expect(a).toEqual([`${U}:ai.a`, `${U}:ai.b`]);
    registerEvidenceHooks({ onEvidenceChanged: lb });
    await fire("mastery", U, ["ai.c"]);
    expect(a).toHaveLength(2);
    expect(b).toEqual([`${U}:ai.c`]);
    unregisterEvidenceHooks();
    await fire("mastery", U, ["ai.d"]);
    expect(b).toHaveLength(1);
  });

  test("a mastery acceptance fires the same registered listener, once, with the skills written", async () => {
    unregisterEvidenceHooks();
    const got: Array<[string, string[]]> = [];
    registerEvidenceHooks({ onEvidenceChanged: (u, s) => void got.push([u, s]) });
    const w = world();
    w.m.deps.onEvidenceChanged = (u, s) => fire("mastery", u, s);
    await submitCheckpoint(w.learn, { userId: U, course, lessonId: lessons[0]!.id, answers: lessons[0]!.checkpoint.map((q) => q.answer) }); // enrols
    const v = await submitProject(w);
    expect(got).toHaveLength(0);
    const task = taskOf(course);
    await reviewSubmission(w.m.deps, task, { reviewerId: ADMIN, submissionId: v.submissionId, decision: "approve", scores: Object.fromEntries(task.rubric.judged.map((j) => [j.id, 0.85])) });
    expect(got).toEqual([[U, ["career.fixture-skill-a", "career.fixture-skill-b"]]]);
    unregisterEvidenceHooks();
  });

  test("an empty skill list fires nothing", async () => {
    unregisterEvidenceHooks();
    const got: string[] = [];
    registerEvidenceHooks({ onEvidenceChanged: (u) => void got.push(u) });
    await fire("mastery", U, []);
    expect(got).toEqual([]);
    unregisterEvidenceHooks();
  });
});

test.describe("Passport proof", () => {
  test("accepted course artifacts become Passport items of source 'mastery', known, with an honest note, from the read model only", () => {
    const items: PassportEvidenceItem[] = proofPassportItems([
      { submissionId: "s1", taskKind: "course_project", taskId: "fixture-learning-basics-1-0-0", title: "Spreadsheet habits project", authority: "reviewer", score: 0.82, acceptedAt: "2026-10-25T10:00:00Z", links: [], hasFile: false },
      { submissionId: "s2", taskKind: "course_simulation", taskId: "fixture-learning-basics-1-0-0", title: "Audit a messy sheet", authority: "reviewer", score: null, acceptedAt: "2026-10-24T10:00:00Z", links: ["https://example.org/x"], hasFile: false },
    ]);
    expect(items.map((i) => [i.source, i.status])).toEqual([["mastery", "known"], ["mastery", "known"]]);
    expect(items[0]!.value).toBe("Project demonstrated · 82%");
    expect(items[1]!.value).toBe("Simulation demonstrated");
    expect(items[0]!.note).toMatch(/human reviewer/);
    expect(items[0]!.note).toMatch(/not an external credential/);
    expect(items[0]!.href).toBe("/app/proof/submissions/s1");
  });
});
