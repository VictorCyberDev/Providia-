import { expect, test } from "@playwright/test";
import { COURSE_JUDGED_MEAN, courseProjectTask, courseSimulationTask, courseTaskId, parseCourseTaskId, sanitizeCourseContent } from "../../src/domain/mastery/course-tasks";
import { decide } from "../../src/domain/mastery/policy";
import { runChecks, rubricSchema } from "../../src/domain/mastery/rubric";
import { baseCourse, courseWith, project, projectBody, prose, simBody } from "./bridge-fixture";

const course = courseWith({ simulation: true });
const task = courseProjectTask(course)!;

test.describe("course rubric to mastery rubric", () => {
  test("ids carry the version and parse back; anything else does not parse", () => {
    expect(courseTaskId("ai-foo", "1.2.3")).toBe("ai-foo-1-2-3");
    expect(parseCourseTaskId("ai-foo-1-2-3")).toEqual({ slug: "ai-foo", version: "1.2.3" });
    expect(parseCourseTaskId("python-3-1-0-0")).toEqual({ slug: "python-3", version: "1.0.0" });
    for (const bad of ["ai-foo", "ai-foo-1-2", "ai-foo-v1-2-3", "../etc-1-0-0", ""]) expect(parseCourseTaskId(bad)).toBeNull();
  });

  test("the built rubric validates, takes its version from the course, and has one judged criterion per course criterion", () => {
    expect(rubricSchema.safeParse(task.rubric).success).toBe(true);
    expect(task.rubric.version).toBe(course.version);
    expect(task.kind).toBe("course_project");
    expect(task.skills).toEqual(["career.fixture-skill-a", "career.fixture-skill-b"]);
    expect(task.rubric.judged).toHaveLength(course.project.rubric.length);
    expect(task.rubric.judged.map((j) => j.weight)).toEqual(course.project.rubric.map((r) => r.weight));
    expect(task.rubric.judged[0]!.descriptor).toContain(course.project.rubric[0]!.excellent.slice(0, 40));
    expect(task.rubric.judgedMean).toBe(COURSE_JUDGED_MEAN);
  });

  test("honesty: no check is independent, so rubric authority is impossible for any course task", () => {
    for (const t of [task, courseSimulationTask(course)!]) {
      expect(t.rubric.checks.some((c) => c.independent)).toBe(false);
      expect(t.rubric.checks.filter((c) => c.required).length).toBeGreaterThan(0);
    }
  });

  test("a course without a simulation has no simulation task", () => {
    expect(courseSimulationTask(baseCourse)).toBeNull();
    expect(courseSimulationTask(course)!.kind).toBe("course_simulation");
  });

  test("the course version is part of the task id, so versions never share a task", () => {
    const v2 = courseWith({ version: "1.1.0" });
    expect(courseProjectTask(v2)!.id).not.toBe(task.id);
    expect(courseProjectTask(v2)!.rubric.version).toBe("1.1.0");
  });
});

test.describe("structural checks (effort and completeness only)", () => {
  const run = (content: unknown, links: string[] = []) => runChecks(task.rubric, { ...(content as object), links, hasFile: false });
  const hardPassed = (r: ReturnType<typeof run>) => r.filter((c) => c.required).every((c) => c.passed);

  test("an answer for every deliverable, long enough and varied, passes every required check", () => {
    const r = run(sanitizeCourseContent("course_project", course, projectBody(course)));
    expect(hardPassed(r)).toBe(true);
  });

  test("a missing deliverable, a short one, padding and copy-paste each fail a required check", () => {
    const answers = project(course);
    const cases: Record<string, string[]> = {
      missing: [answers[0]!],
      short: [answers[0]!, "too short"],
      padded: [answers[0]!, Array(120).fill("filler").join(" ")],
      copied: [answers[0]!, answers[0]!],
    };
    for (const [name, a] of Object.entries(cases)) {
      const content = sanitizeCourseContent("course_project", course, { deliverables: a });
      expect(hardPassed(run(content)), name).toBe(false);
    }
  });

  test("a link is advisory: its absence never blocks", () => {
    const r = run(sanitizeCourseContent("course_project", course, projectBody(course)), []);
    expect(r.find((c) => c.id === "evidence-links")).toMatchObject({ required: false, passed: false });
    expect(hardPassed(r)).toBe(true);
  });

  test("a learner cannot forge a check by putting `links` or `hasFile` in their answers: the sanitiser drops unknown slots", () => {
    const s = sanitizeCourseContent("course_project", course, { deliverables: project(course), links: ["https://x.example"], hasFile: true, outcome: "accepted" });
    expect(Object.keys(s)).toEqual(["deliverables"]);
  });

  test("the sanitiser accepts an array or a d1.. map, caps length, drops non-strings and extra slots", () => {
    const viaMap = sanitizeCourseContent("course_project", course, { deliverables: { d1: "a", d2: "b", d9: "ignored" } });
    expect(viaMap).toEqual({ deliverables: { d1: "a", d2: "b" } });
    const odd = sanitizeCourseContent("course_project", course, { deliverables: [123, { x: 1 }, "ok"] });
    expect(odd).toEqual({});
    const big = sanitizeCourseContent("course_project", course, { deliverables: ["x".repeat(50_000)] }) as { deliverables: Record<string, string> };
    expect(big.deliverables.d1!.length).toBe(12_000);
    expect(sanitizeCourseContent("course_project", course, null)).toEqual({});
    expect(sanitizeCourseContent("course_project", course, { deliverables: "text" })).toEqual({});
  });

  test("simulation slots are tasks t1..", () => {
    const sim = courseSimulationTask(course)!;
    const content = sanitizeCourseContent("course_simulation", course, simBody(course));
    expect(Object.keys((content as { tasks: object }).tasks)).toEqual(["t1", "t2", "t3"]);
    expect(runChecks(sim.rubric, { ...content, links: [], hasFile: false }).filter((c) => c.required).every((c) => c.passed)).toBe(true);
  });
});

test.describe("the acceptance policy applied to course rubrics", () => {
  const checks = runChecks(task.rubric, { ...sanitizeCourseContent("course_project", course, projectBody(course)), links: [], hasFile: false });
  const perfect = Object.fromEntries(task.rubric.judged.map((j) => [j.id, 1]));

  test("hard checks passed plus a perfect AI proposal is pending_review, never accepted", () => {
    const d = decide({ rubric: task.rubric, submitterId: "u", checks, aiProposal: perfect });
    expect(d.outcome).toBe("pending_review");
    expect(d.authority).toBeNull();
    expect(d.reasons.join(" ")).toMatch(/no independent artifact check/);
  });

  test("a reviewer other than the learner can accept, with reviewer authority, if their own scores meet the minimums", () => {
    const ok = decide({ rubric: task.rubric, submitterId: "u", checks, aiProposal: perfect, reviewer: { reviewerId: "r", decision: "approve", scores: perfect } });
    expect(ok).toMatchObject({ outcome: "accepted", authority: "reviewer" });
    const low = decide({ rubric: task.rubric, submitterId: "u", checks, aiProposal: perfect, reviewer: { reviewerId: "r", decision: "approve", scores: Object.fromEntries(task.rubric.judged.map((j) => [j.id, 0.1])) } });
    expect(low.outcome).toBe("needs_revision");
  });

  test("the learner approving their own work is ignored", () => {
    const d = decide({ rubric: task.rubric, submitterId: "u", checks, aiProposal: perfect, reviewer: { reviewerId: "u", decision: "approve", scores: perfect } });
    expect(d.outcome).toBe("pending_review");
  });

  test("failed hard checks cannot be rescued by a reviewer approval", () => {
    const bad = runChecks(task.rubric, { ...sanitizeCourseContent("course_project", course, { deliverables: ["short"] }), links: [], hasFile: false });
    const d = decide({ rubric: task.rubric, submitterId: "u", checks: bad, aiProposal: perfect, reviewer: { reviewerId: "r", decision: "approve", scores: perfect } });
    expect(d.outcome).toBe("needs_revision");
  });

  test("prose helper sanity: different tags give different words", () => {
    expect(prose("a", 5)).not.toBe(prose("b", 5));
  });
});
