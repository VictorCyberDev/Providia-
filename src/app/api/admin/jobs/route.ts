import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";
import { COMMISSIONING_QUOTAS, runGrowthIntelligence } from "@/lib/growth-os/worker";
import { llmConfig } from "@/lib/growth-os/llm";
import { searchProvider } from "@/lib/growth-os/discovery";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Job observability: last run, last success and recent runs per job. ?status=failed filters the recent list. POST {job} runs a job now (safe to repeat; the worker never sends). */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const status = new URL(request.url).searchParams.get("status");
  let q = g.db.from("job_runs").select("id, job, trigger, status, started_at, finished_at, processed, created, skipped, errors, summary, detail").order("started_at", { ascending: false }).limit(200);
  if (status && ["running", "succeeded", "failed", "skipped"].includes(status)) q = q.eq("status", status);
  const { data } = await q;
  const runs = data ?? [];
  const jobs = new Map<string, { job: string; lastRunAt: string | null; lastStatus: string | null; lastSuccessAt: string | null; durationMs: number | null; created: number; errors: number; summary: string | null }>();
  for (const r of runs) {
    const j = jobs.get(r.job as string) ?? { job: r.job as string, lastRunAt: null, lastStatus: null, lastSuccessAt: null, durationMs: null, created: 0, errors: 0, summary: null };
    if (!j.lastRunAt) {
      j.lastRunAt = r.started_at as string;
      j.lastStatus = r.status as string;
      j.durationMs = r.finished_at ? Date.parse(r.finished_at as string) - Date.parse(r.started_at as string) : null;
      j.created = r.created as number;
      j.errors = r.errors as number;
      j.summary = r.summary as string | null;
    }
    if (!j.lastSuccessAt && r.status === "succeeded") j.lastSuccessAt = r.started_at as string;
    jobs.set(r.job as string, j);
  }
  return Response.json({ jobs: [...jobs.values()], runs: runs.slice(0, 50), schedule: [{ job: "growth_intelligence", cron: "30 5 * * *", note: "05:30 UTC = 06:30 Africa/Lagos, via the growth-intelligence GitHub Actions workflow" }], llmConfigured: Boolean(llmConfig()), discoveryProvider: searchProvider()?.id ?? "none" }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as { job?: string } | null;
  if (b?.job !== "growth_intelligence") return Response.json({ reason: "unknown-job" }, { status: 400, headers: noStore });
  await audit(g.db, g.userId ?? "admin", "job_run_now", "job", b.job);
  const r = await runGrowthIntelligence(g.db, { trigger: "manual", llm: llmConfig(), quotas: COMMISSIONING_QUOTAS });
  return Response.json({ ok: !r.error, runId: r.runId, error: r.error, stats: r.stats && { created: r.stats.created, skipped: r.stats.skipped, errors: r.stats.errors, summary: r.stats.summary } }, { headers: noStore });
}
