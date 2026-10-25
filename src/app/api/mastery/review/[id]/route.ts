import { adminOnly } from "@/lib/admin-server";
import { taskFor } from "@/lib/mastery/content";
import { fail, isObject, isUuid, json, readJson } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";
import { reviewSubmission } from "@/lib/mastery/service";
import { viewSubmission } from "@/lib/mastery/view";

export const dynamic = "force-dynamic";

/**
 * A human reviewer's verdict on a queued submission: { decision: "approve" | "revise" | "reject", scores?: {criterion: 0..1}, note }.
 * The reviewer id comes from the verified admin session, never the body. Approval still has to satisfy the rubric.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await adminOnly(request);
  if ("error" in gate) return gate.error;
  if (!gate.userId) return json(401, { reason: "signed-out" });
  const { id } = await ctx.params;
  if (!isUuid(id)) return json(404, { reason: "not-found" });
  const body = await readJson(request, 20_000);
  if (body instanceof Response) return body;
  if (!isObject(body) || (body.decision !== "approve" && body.decision !== "revise" && body.decision !== "reject")) return json(400, { reason: "bad-request" });
  const deps = masteryDeps();
  const sub = await deps.store.getSubmission(id);
  const task = sub ? taskFor(sub.taskKind, sub.taskId) : null;
  if (!sub || !task) return json(404, { reason: "not-found" });
  try {
    await reviewSubmission(deps, task, {
      reviewerId: gate.userId,
      submissionId: id,
      decision: body.decision,
      scores: isObject(body.scores) ? (body.scores as Record<string, number>) : {},
      note: typeof body.note === "string" ? body.note : "",
    });
    return json(200, { submission: viewSubmission(task, sub, await deps.store.listEvaluations(id)) });
  } catch (e) {
    return fail(e);
  }
}
