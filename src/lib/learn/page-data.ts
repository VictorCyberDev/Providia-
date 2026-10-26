import type { Course } from "@/domain/learn/course";
import { currentLearner, learnBackendReady, type Learner } from "./auth";
import { learnDeps } from "./runtime";
import { courseStatus, type CourseStatus } from "./service";

/** What a Learn page knows about the viewer. Public pages stay fully readable in every state. */
export type Viewer =
  | { kind: "off" }
  | { kind: "signed-out" }
  | { kind: "in"; learner: Learner; status: CourseStatus | null };

/** Reads the viewer and, when signed in, their server-side status for this course. A read failure yields status null (shown as "temporarily unavailable"), never a guess. */
export async function viewerFor(course: Course): Promise<Viewer> {
  if (!learnBackendReady()) return { kind: "off" };
  const learner = await currentLearner();
  if (!learner) return { kind: "signed-out" };
  try {
    return { kind: "in", learner, status: await courseStatus(learnDeps(), learner.id, course) };
  } catch {
    return { kind: "in", learner, status: null };
  }
}
