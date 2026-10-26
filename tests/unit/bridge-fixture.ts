import { readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema, type Course } from "../../src/domain/learn/course";
import { courseProjectTask, courseSimulationTask, courseTaskId } from "../../src/domain/mastery/course-tasks";
import { latestDecision } from "../../src/lib/mastery/store";
import type { MemoryMasteryStore } from "../../src/lib/mastery/memory-store";

/** Shared fixtures for the bridge specs. The base course is the schema-valid fixture course; variants add a required project and a simulation. */
export const baseCourse: Course = courseSchema.parse(JSON.parse(readFileSync(join(__dirname, "../fixtures/courses/fixture-learning-basics.json"), "utf8")));

const rubric = [
  { criterion: "Clear headings and units", weight: 0.4, excellent: "Every column states the measured thing and its unit, and the sheet reads without explanation.", adequate: "Most columns have clear headings; a unit or two is missing.", insufficient: "Headings are vague or missing, so the sheet cannot be read alone." },
  { criterion: "Totals checked a second way", weight: 0.3, excellent: "A total is checked with an independent estimate and the difference is explained.", adequate: "A second check is mentioned but not carried through.", insufficient: "No second check of any total is shown." },
  { criterion: "One-line summary with its limit", weight: 0.3, excellent: "The summary states the result, its unit and one honest limit.", adequate: "The summary states a result but not its limit.", insufficient: "There is no summary or it overstates the result." },
];

export function courseWith(over: { version?: string; projectRequired?: boolean; simulation?: boolean } = {}): Course {
  const c: Course = {
    ...baseCourse,
    version: over.version ?? baseCourse.version,
    completion: { ...baseCourse.completion, projectRequired: over.projectRequired ?? true },
    project: { ...baseCourse.project, skills: ["career.fixture-skill-a", "career.fixture-skill-b"] },
  };
  if (over.simulation) {
    c.simulation = {
      title: "Fixture simulation: audit a messy sheet",
      scenario: "A colleague hands you a sheet with merged cells, mixed units and a total that looks too high. You have one hour to make it trustworthy before a meeting that starts this afternoon. Nobody else has time to look at it first, and the people in the meeting will rely on the total you send them, so you must decide what to fix and what to flag.",
      tasks: ["List the three biggest problems you find in the sheet and why each matters.", "Describe how you would check the total a second way, step by step.", "Write the one-line summary you would send to the meeting, with its limit."],
      rubric,
    };
  }
  return courseSchema.parse(c);
}

/** `n` distinct words, different for every tag, so length and variety checks pass and no two answers match. */
export const prose = (tag: string, n = 90): string => Array.from({ length: n }, (_, i) => `${tag}word${i}`).join(" ");

export const project = (c: Course) => c.project.deliverables.map((_, i) => prose(`p${i}`));
export const projectBody = (c: Course, extra: Record<string, unknown> = {}) => ({ deliverables: project(c), ...extra });
export const simBody = (c: Course) => ({ tasks: c.simulation!.tasks.map((_, i) => prose(`s${i}`, 60)) });

export const lookupOf = (...courses: Course[]) => (slug: string) => courses.find((c) => c.slug === slug);
export const taskOf = (c: Course, kind: "course_project" | "course_simulation" = "course_project") => (kind === "course_project" ? courseProjectTask(c) : courseSimulationTask(c))!;
export const taskIdOf = (c: Course) => courseTaskId(c.slug, c.version);

/** What the learn_accepted_projects view does, over the in-memory store: an accepted decision on a course_project submission at that version. */
export function acceptedProject(store: MemoryMasteryStore, userId: string, slug: string, version: string): boolean {
  return store.subs.some((s) => s.userId === userId && s.taskKind === "course_project" && s.taskId === courseTaskId(slug, version) && s.taskVersion === version && latestDecision(store.evals.filter((e) => e.submissionId === s.id))?.outcome === "accepted");
}
