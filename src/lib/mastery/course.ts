import type { Course } from "@/domain/learn/course";
import { courseTaskId, sanitizeCourseContent } from "@/domain/mastery/course-tasks";
import { courseBySlug } from "@/lib/learn/source";
import { courseTaskFor } from "./content";
import { MasteryError, submitWork, type MasteryDeps, type Verdict } from "./service";

/**
 * Submitting a course project or simulation through the mastery pipeline. The learner chooses which course and which slot each
 * answer belongs to; the server decides the course version (the current file), the rubric, the checks and the outcome.
 */
export interface CourseSubmitInput {
  userId: string;
  kind: "course_project" | "course_simulation";
  courseSlug: string;
  /** If the client states a version (through a task id), it must be the current one. */
  expectedVersion?: string;
  content: unknown;
  links?: unknown;
  /** Has this learner enrolled in this exact course version? Injected so tests need no database. */
  enrolled: (userId: string, slug: string, version: string) => Promise<boolean>;
}

export async function submitCourseWork(deps: MasteryDeps, input: CourseSubmitInput, lookup: (slug: string) => Course | undefined = courseBySlug): Promise<Verdict> {
  const course = lookup(input.courseSlug);
  if (!course) throw new MasteryError("not_found", "course not found");
  if (input.expectedVersion && input.expectedVersion !== course.version) throw new MasteryError("conflict", `this course is now at version ${course.version}; submit against the current version`);
  const task = courseTaskFor(input.kind, courseTaskId(course.slug, course.version), lookup);
  if (!task) throw new MasteryError("not_found", input.kind === "course_simulation" ? "this course has no simulation" : "task not found");
  let enrolled = false;
  try {
    enrolled = await input.enrolled(input.userId, course.slug, course.version);
  } catch {
    throw new MasteryError("blocked", "enrolment could not be checked right now; try again");
  }
  if (!enrolled) throw new MasteryError("blocked", `enrol in ${course.title} (version ${course.version}) before submitting its ${input.kind === "course_simulation" ? "simulation" : "project"}`);
  const content = sanitizeCourseContent(input.kind, course, input.content);
  return submitWork(deps, { userId: input.userId, task, content, links: input.links ?? [], file: null });
}
