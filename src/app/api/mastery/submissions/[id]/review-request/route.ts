import { taskFor } from "@/lib/mastery/content";
import { fail, isUuid, json, learnerOnly } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";
import { requestHumanReview } from "@/lib/mastery/service";
import { viewSubmission } from "@/lib/mastery/view";

export const dynamic = "force-dynamic";

/** Ask a person to look at work an automated evaluation marked down. This only queues it; it never changes a score. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json(404, { reason: "not-found" });
  const deps = masteryDeps();
  const sub = await deps.store.getSubmission(id);
  const task = sub ? taskFor(sub.taskKind, sub.taskId) : null;
  if (!sub || sub.userId !== who.userId || !task) return json(404, { reason: "not-found" });
  try {
    await requestHumanReview(deps, task, who.userId, id);
    return json(200, { submission: viewSubmission(task, sub, await deps.store.listEvaluations(id)) });
  } catch (e) {
    return fail(e);
  }
}
