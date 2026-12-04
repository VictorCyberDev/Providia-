import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { courseSchema, shortCourseSchema, validateAnyCourse, auditCourses } from "../../src/domain/learn/course";
import { FakeLearnStore, FakeLedger } from "../fixtures/courses/fake-store";
import { permutation } from "../../src/domain/learn/completion";
import { ensureVersion, submitCheckpoint, startAssessment, submitAssessment, recordCompletionIfComplete, issueCertificate, courseStatus, type LearnDeps } from "../../src/lib/learn/service";

/** Contract regression only; no production learner, licence, or publication is fabricated. */
const full = courseSchema.parse(JSON.parse(readFileSync("tests/fixtures/courses/fixture-learning-basics.json", "utf8")));

function shortFixture() {
  const lessonSet = full.modules.flatMap(m => m.lessons).slice(0, 3).map(l => ({ ...l, minutes: 10 }));
  const lessonModule = {
    ...full.modules[0]!,
    lessons: lessonSet,
    visual: {
      src: "/course-assets/short-course-diagram.svg",
      alt: "A three-step visual explanation showing the input, the learner's practice, and a measurable output.",
      textAlternative: "The diagram describes a sequence: inspect the task and its starting evidence; practise a method and compare the intermediate result; then review the output against the objective.",
      rights: "Original diagram authored for Providia; no third-party mark or endorsement.",
    },
  };
  return {
    ...full,
    format: "short-v1" as const,
    version: "1.0.0",
    estimatedHours: 0.5,
    modules: [lessonModule],
    assessment: { ...full.assessment, items: full.assessment.items.slice(0, 5).map(i => ({...i, module: lessonModule.id})) },
    project: { ...full.project, estimatedHours: 0.25 },
    completion: { ...full.completion, projectRequired: true },
  };
}

test("historical full course contract remains unchanged", () => {
  expect(courseSchema.safeParse(full).success).toBe(true);
  expect(shortCourseSchema.safeParse(full).success).toBe(false);
});
test("short-v1 course is admitted without forcing eight filler lessons", () => {
  const short = shortFixture();
  expect(courseSchema.safeParse(short).success).toBe(false);
  expect(shortCourseSchema.safeParse(short).success).toBe(true);
  expect(validateAnyCourse(short).success).toBe(true);
  const report = auditCourses([{file: short.slug + ".json",data:short}],
    [{n:1,slug:short.slug,title:short.title,school:short.school,schoolName:"QA",cluster:short.cluster}]);
  const problems = report.results[0]?.problems.join(" ") ?? "";
  expect(problems).not.toContain("only 1 modules");
  expect(problems).not.toContain("only 3 lessons");
  expect(problems).not.toContain("assessment has 5 items");
});
test("duration, practice, assessment and local accessible visual are mandatory", () => {
  const original = shortFixture();
  expect(shortCourseSchema.safeParse({...original, estimatedHours: 0.2}).success).toBe(false);
  expect(shortCourseSchema.safeParse({...original, modules:[{...original.modules[0],lessons:original.modules[0].lessons.slice(0,2)}]}).success).toBe(false);
  expect(shortCourseSchema.safeParse({...original, assessment:{...original.assessment,items:original.assessment.items.slice(0,4)}}).success).toBe(false);
  expect(shortCourseSchema.safeParse({...original, modules:[{...original.modules[0],visual:undefined}]}).success).toBe(false);
  expect(shortCourseSchema.safeParse({...original, completion:{...original.completion,projectRequired:false}}).success).toBe(false);
  expect(shortCourseSchema.safeParse({...original, modules:[{...original.modules[0],visual:{...original.modules[0].visual,src:"https://remote.example/image.png"}}]}).success).toBe(false);
});

test("short-v1 uses the real scoring/completion service and requires accepted project evidence", async () => {
  const course = shortCourseSchema.parse(shortFixture());
  const store = new FakeLearnStore();
  const evidence = new FakeLedger();
  const uid = "00000000-0000-4000-8000-0000000000a1";
  let acceptedProject = false;
  const deps: LearnDeps = {
    store, evidence, newSeed: () => "short-fixture-0123456789abcdef",
    projectAccepted: async () => acceptedProject,
  };
  await ensureVersion(deps, course);
  await store.enroll(uid, course.slug, course.version);
  expect((await courseStatus(deps, uid, course)).enrolled).toBe(true);
  for (const lesson of course.modules.flatMap(m => m.lessons)) {
    const result = await submitCheckpoint(deps, {
      userId: uid, course, lessonId: lesson.id, answers: lesson.checkpoint.map(q => q.answer),
    });
    expect(result.passed).toBe(true);
  }
  const started = await startAssessment(deps, {userId:uid,course});
  const row = await store.attempt(uid,started.attemptId);
  expect(row).not.toBeNull();
  const answers = Object.fromEntries((row?.itemIds ?? []).map(id => {
    const item = course.assessment.items.find(x => x.id === id)!;
    return [id, permutation(row!.seed,id,4).indexOf(item.answer)];
  }));
  const graded = await submitAssessment(deps, {userId:uid,course,attemptId:started.attemptId,answers});
  expect(graded.result.passed).toBe(true);
  expect(graded.completion.complete).toBe(false);
  await expect(issueCertificate(deps,{userId:uid,course,name:"Ada Learner",namePublic:false})).rejects.toMatchObject({code:"not-complete"});
  acceptedProject = true; // simulated external reviewer acceptance, not a fabricated production review
  expect(await recordCompletionIfComplete(deps,uid,course)).toBe(true);
  expect((await courseStatus(deps,uid,course)).completion.complete).toBe(true);
  const cert = await issueCertificate(deps,{userId:uid,course,name:"Ada Learner",namePublic:false});
  expect(cert.created).toBe(true);
});
