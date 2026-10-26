import { isCourseKind } from "@/domain/mastery/tasks";
import { parseCourseTaskId } from "@/domain/mastery/course-tasks";
import { submitCourseWork } from "@/lib/mastery/course";
import { learnDeps } from "@/lib/learn/runtime";
import { sanitizeProjectContent, sanitizeSimulationAnswers } from "@/domain/mastery/answers";
import { getProject, getSimulation, taskFor } from "@/lib/mastery/content";
import { fail, isObject, isSlug, json, learnerOnly, readJson } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";
import { lockRun } from "@/lib/mastery/runs";
import { MasteryError, submitWork } from "@/lib/mastery/service";
import { mimeFromObjectName } from "@/lib/mastery/uploads";
import { viewSubmission } from "@/lib/mastery/view";
import { adminDb } from "@/lib/collector/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PER_HOUR = 12;

/**
 * Submit a project or a simulation. The client sends only its answers; who it is, which rubric applies, what the checks are
 * and what the outcome is are all decided here. Evidence is written by the service only after a stored accepting decision.
 */
export async function POST(request: Request) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const body = await readJson(request, 120_000);
  if (body instanceof Response) return body;
  if (isObject(body) && typeof body.taskKind === "string" && isCourseKind(body.taskKind)) return submitCourse(who.userId, body.taskKind, body);
  if (!isObject(body) || (body.taskKind !== "project" && body.taskKind !== "simulation") || !isSlug(body.taskId)) return json(400, { reason: "bad-request" });
  const task = taskFor(body.taskKind, body.taskId);
  if (!task) return json(404, { reason: "not-found" });
  try {
    const deps = masteryDeps();
    const recent = (await deps.store.listSubmissions(who.userId, 50)).filter((s) => Date.parse(s.createdAt) > Date.now() - 3_600_000);
    if (recent.length >= MAX_PER_HOUR) throw new MasteryError("rate_limited", "too many submissions this hour; try again later");

    let content: Record<string, unknown>;
    if (task.kind === "simulation") content = sanitizeSimulationAnswers(getSimulation(task.id)!, body.answers);
    else content = sanitizeProjectContent(getProject(task.id)!, body);

    let file: { path: string; mime: string; size: number } | null = null;
    if (task.kind === "project" && getProject(task.id)!.allowFile && isObject(body.file) && typeof body.file.path === "string") {
      // the path must be an object the server itself stored for this learner
      const path = body.file.path;
      if (!path.startsWith(`${who.userId}/`) || path.includes("..")) throw new MasteryError("forbidden", "file does not belong to you");
      const dir = path.split("/").slice(0, -1).join("/");
      const name = path.split("/").pop() ?? "";
      const { data } = await adminDb().storage.from("mastery-artifacts").list(dir, { search: name, limit: 5 });
      const obj = data?.find((o) => o.name === name);
      if (!obj) throw new MasteryError("bad_input", "uploaded file not found");
      const mime = mimeFromObjectName(name);
      const size = Number(obj.metadata?.size ?? 0);
      if (!mime || !(size > 0)) throw new MasteryError("bad_input", "uploaded file is not usable");
      file = { path, mime, size };
    }

    const verdict = await submitWork(deps, { userId: who.userId, task, content, links: body.links ?? [], file });
    if (task.kind === "simulation") await lockRun(who.userId, task.id, verdict.submissionId).catch(() => undefined);
    const sub = await deps.store.getSubmission(verdict.submissionId);
    const view = sub ? viewSubmission(task, sub, await deps.store.listEvaluations(sub.id)) : null;
    return json(verdict.created ? 201 : 200, { submissionId: verdict.submissionId, created: verdict.created, evidenceRecorded: verdict.evidenceRecorded, submission: view });
  } catch (e) {
    return fail(e);
  }
}

/**
 * A course project or simulation: { taskKind: "course_project" | "course_simulation", courseSlug | taskId, deliverables | tasks, links? }.
 * The course version, rubric and outcome are decided here from the course file; enrolment in that version is required.
 */
async function submitCourse(userId: string, kind: "course_project" | "course_simulation", body: Record<string, unknown>): Promise<Response> {
  const fromId = isSlug(body.taskId) ? parseCourseTaskId(body.taskId) : null;
  const slug = isSlug(body.courseSlug) ? body.courseSlug : fromId?.slug;
  if (!slug) return json(400, { reason: "bad-request" });
  try {
    const deps = masteryDeps();
    const recent = (await deps.store.listSubmissions(userId, 50)).filter((s) => Date.parse(s.createdAt) > Date.now() - 3_600_000);
    if (recent.length >= MAX_PER_HOUR) throw new MasteryError("rate_limited", "too many submissions this hour; try again later");
    const verdict = await submitCourseWork(deps, {
      userId,
      kind,
      courseSlug: slug,
      expectedVersion: fromId?.version,
      content: body,
      links: body.links ?? [],
      enrolled: async (u, s, v) => (await learnDeps().store.enrollment(u, s, v)) !== null,
    });
    const sub = await deps.store.getSubmission(verdict.submissionId);
    const task = sub ? taskFor(sub.taskKind, sub.taskId) : null;
    const view = sub && task ? viewSubmission(task, sub, await deps.store.listEvaluations(sub.id)) : null;
    return json(verdict.created ? 201 : 200, { submissionId: verdict.submissionId, created: verdict.created, evidenceRecorded: verdict.evidenceRecorded, submission: view });
  } catch (e) {
    return fail(e);
  }
}
