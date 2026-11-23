import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { courseSchema, shortCourseSchema, validateAnyCourse, auditCourses } from "../../src/domain/learn/course";

/** Contract regression only; no production learner, licence, or publication is fabricated. */
const full = courseSchema.parse(JSON.parse(readFileSync("tests/fixtures/courses/fixture-learning-basics.json", "utf8")));

function shortFixture() {
  const lessonSet = full.modules.flatMap(m => m.lessons).slice(0, 3).map(l => ({ ...l, minutes: 10 }));
  const module = {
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
    modules: [module],
    assessment: { ...full.assessment, items: full.assessment.items.slice(0, 5).map(i => ({...i, module: module.id})) },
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
