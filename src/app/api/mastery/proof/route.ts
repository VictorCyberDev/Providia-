import { evidenceStates } from "@/domain/mastery/states";
import { loadEvidence } from "@/lib/career/evidence-server";
import { adminDb } from "@/lib/collector/db";
import { taskForView } from "@/lib/mastery/content";
import type { TaskKind } from "@/domain/mastery/tasks";
import { json, learnerOnly } from "@/lib/mastery/http";
import { proofPassportItems, type AcceptedArtifactRow } from "@/lib/mastery/passport";
import { masteryDeps } from "@/lib/mastery/runtime";
import { viewSubmission } from "@/lib/mastery/view";

export const dynamic = "force-dynamic";

/**
 * The learner's proof summary: explicit evidence states per skill (from the ledger, never a boolean), their
 * submissions with stored outcomes, and the accepted artifacts as Passport items (a read model over the same rows).
 */
export async function GET(request: Request) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const deps = masteryDeps();
  const [records, subs, accepted] = await Promise.all([
    loadEvidence(who.userId),
    deps.store.listSubmissions(who.userId, 100),
    adminDb().from("mastery_accepted_artifacts").select("submission_id, task_kind, task_id, task_version, links, file_path, authority, score, accepted_at").eq("user_id", who.userId).order("accepted_at", { ascending: false }).limit(100),
  ]);
  const submissions = [];
  for (const s of subs) {
    const task = taskForView(s.taskKind, s.taskId, s.taskVersion);
    if (task) submissions.push(viewSubmission(task, s, await deps.store.listEvaluations(s.id)));
  }
  const rows: AcceptedArtifactRow[] = (accepted.data ?? []).flatMap((r) => {
    const task = taskForView(r.task_kind as TaskKind, r.task_id as string, r.task_version as string);
    if (!task) return [];
    return [{ submissionId: r.submission_id as string, taskKind: r.task_kind as TaskKind, taskId: r.task_id as string, title: task.title, authority: r.authority as "rubric" | "reviewer", score: r.score === null ? null : Number(r.score), acceptedAt: r.accepted_at as string, links: (r.links as string[]) ?? [], hasFile: !!r.file_path }];
  });
  return json(200, { states: evidenceStates(records), submissions, passportItems: proofPassportItems(rows) });
}
