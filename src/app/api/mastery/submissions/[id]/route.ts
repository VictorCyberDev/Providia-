import { taskForView } from "@/lib/mastery/content";
import { isUuid, json, learnerOnly } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";
import { viewSubmission } from "@/lib/mastery/view";

export const dynamic = "force-dynamic";

/** A learner's own submission with its stored evaluation. Another learner's id is indistinguishable from a missing one. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json(404, { reason: "not-found" });
  const deps = masteryDeps();
  const sub = await deps.store.getSubmission(id);
  const task = sub ? taskForView(sub.taskKind, sub.taskId, sub.taskVersion) : null;
  if (!sub || sub.userId !== who.userId || !task) return json(404, { reason: "not-found" });
  return json(200, { submission: viewSubmission(task, sub, await deps.store.listEvaluations(id)) });
}
