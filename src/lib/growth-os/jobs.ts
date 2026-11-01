import type { SupabaseClient } from "@supabase/supabase-js";

export type JobTrigger = "schedule" | "manual" | "commissioning";
export interface JobStats { processed: number; created: number; skipped: number; errors: number; summary?: string; detail?: Record<string, unknown> }

/**
 * Wrap a job so its start, outcome and counts are always recorded in job_runs.
 * A thrown error becomes a failed run, never a silent one. A callback that returns
 * non-zero `errors` is also a failed run: dashboards and schedulers must never
 * report success when a bounded worker completed with provider/research failures.
 */
export async function withJob<T extends JobStats>(db: SupabaseClient, job: string, trigger: JobTrigger, fn: (runId: number | null) => Promise<T>): Promise<{ runId: number | null; stats: T | null; error: string | null }> {
  const { data } = await db.from("job_runs").insert({ job, trigger }).select("id").single();
  const runId = (data?.id as number | undefined) ?? null;
  try {
    const stats = await fn(runId);
    const failed = stats.errors > 0;
    const summary = (stats.summary ?? (failed ? `${stats.errors} error${stats.errors === 1 ? "" : "s"}` : "")).slice(0, 1000);
    if (runId) {
      await db.from("job_runs").update({
        status: failed ? "failed" : "succeeded",
        finished_at: new Date().toISOString(),
        processed: stats.processed,
        created: stats.created,
        skipped: stats.skipped,
        errors: stats.errors,
        summary,
        detail: stats.detail ?? {},
      }).eq("id", runId);
    }
    return { runId, stats, error: failed ? (summary || `${stats.errors} errors`) : null };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : "unknown").slice(0, 500);
    if (runId) await db.from("job_runs").update({ status: "failed", finished_at: new Date().toISOString(), errors: 1, summary: msg }).eq("id", runId);
    return { runId, stats: null, error: msg };
  }
}

export async function audit(db: SupabaseClient, actor: string, action: string, targetType: string | null, targetId: string | null, detail: Record<string, unknown> = {}) {
  await db.from("admin_audit").insert({ actor, action: action.slice(0, 80), target_type: targetType, target_id: targetId, detail });
}

/** Insert an action-queue item once per dedupe key. Returns false when it already exists. */
export async function queueAction(db: SupabaseClient, a: { kind: string; title: string; why?: string; severity?: "low" | "normal" | "high"; deepLink?: string; dedupeKey: string; payload?: Record<string, unknown> }): Promise<boolean> {
  const { error } = await db.from("admin_actions").insert({ kind: a.kind, title: a.title.slice(0, 240), why: a.why?.slice(0, 1000), severity: a.severity ?? "normal", deep_link: a.deepLink, dedupe_key: a.dedupeKey, payload: a.payload ?? {} });
  return !error;
}
