import { adminOnly } from "@/lib/admin-server";
import { coursePromptsFor, taskFor } from "@/lib/mastery/content";
import { json } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";
import { viewSubmission } from "@/lib/mastery/view";

export const dynamic = "force-dynamic";

/** Reviewer queue: submissions waiting for a human. Admin only (ADMIN_EMAILS), same gate as the rest of /api/admin. */
export async function GET(request: Request) {
  const gate = await adminOnly(request);
  if ("error" in gate) return gate.error;
  const deps = masteryDeps();
  const pending = await deps.store.pendingReview(50);
  const items = [];
  for (const sub of pending) {
    const task = taskFor(sub.taskKind, sub.taskId);
    if (!task) continue;
    items.push({
      submission: viewSubmission(task, sub, await deps.store.listEvaluations(sub.id)),
      // what the reviewer needs to judge: the learner's own answers (untrusted text, rendered as text only) and the criteria
      content: sub.content,
      links: sub.links,
      learnerId: sub.userId,
      prompts: coursePromptsFor(task),
      criteria: task.rubric.judged.map((j) => ({ id: j.id, label: j.label, descriptor: j.descriptor, minScore: j.minScore })),
    });
  }
  return json(200, { items });
}
