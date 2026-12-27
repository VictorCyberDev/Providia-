import { DAILY_PLAN } from "@/domain/growth/checkpoint";
import { cronSecretOk } from "@/lib/growth/auth";
import { call, cronRpc } from "@/lib/growth/db";
import { deriveIdempotencyKey } from "@/lib/growth/canonical";
import { runExternalAdapters } from "@/lib/growth/external";
import { scoreAndStore } from "@/lib/growth/scoring";
import { runSense } from "@/lib/growth/sensing";
import { SITE_URL } from "@/lib/config";
import { runLifecycleCycle } from "@/lib/growth-os/lifecycle-delivery";

/**
 * Growth sensing jobs (M19), called by Supabase pg_cron (or any scheduler) with the CRON_SECRET bearer, the same convention as
 * /api/cron/[job]. NOT GitHub Actions. They only measure: they ingest k-anonymous aggregates and score demand. Deciding,
 * creating and distributing is done by the external operator through /api/growth/<verb>.
 *   sense:    ingest yesterday's internal signals (+ own sitemap), derive demand objects/observations, checkpoint the day's run
 *   score:    recompute the explainable priority score of active demand objects
 *   purge:    delete search-term rows older than 395 days
 * ?date=YYYY-MM-DD re-runs a specific day (idempotent).
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const JOBS = ["sense", "score", "purge", "lifecycle"] as const;
type Job = (typeof JOBS)[number];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (!(JOBS as readonly string[]).includes(job)) return new Response("Not found", { status: 404 });
  const started = Date.now();
  const rpc = await cronRpc();
  const q = new URL(request.url).searchParams.get("date");
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const date = q && ISO.test(q) ? q : yesterday;
  const today = new Date().toISOString().slice(0, 10);
  let result: unknown;
  try {
    switch (job as Job) {
      case "sense": {
        const start = { run_key: `daily.${date}`, kind: "daily", plan: [...DAILY_PLAN], operator_label: "cron" };
        const state = await call<{ run: { id: string } }>(rpc, "growth_api_start_run", { p_key: deriveIdempotencyKey("run", start), p: start });
        const runId = state.run.id;
        const report = await runSense(rpc, { from: date, to: date }, runId);
        const external = await runExternalAdapters({ fetcher: (u, i) => fetch(u, { ...i, redirect: "error", signal: AbortSignal.timeout(10_000) }), siteUrl: SITE_URL, today: date });
        let externalRecorded = 0;
        for (const a of external) {
          for (const s of a.signals) {
            const body = { ...s, run_id: runId };
            await call(rpc, "growth_api_record_signal", { p_key: deriveIdempotencyKey("sig", body), p: body });
            externalRecorded++;
          }
        }
        const chk = { run_id: runId, step: "sense", cursor: { senseDate: date, signalsRecorded: report.recorded, externalRecorded } };
        // A run the operator already completed is closed; re-sensing the same day must not fail because of that.
        await call(rpc, "growth_api_checkpoint_run", { p_key: deriveIdempotencyKey("chk", chk), p: chk }).catch((e: unknown) => {
          if (!(e instanceof Error && e.message.includes("growth:run_closed"))) throw e;
        });
        result = { runId, report, external: external.map((a) => ({ slug: a.slug, status: a.status, signals: a.signals.length, note: a.note })) };
        break;
      }
      case "score": {
        const objects = await call<Array<{ id: string }>>(rpc, "growth_api_list_demand_objects", { p: { status: "active", limit: 200 } });
        let scored = 0, unknown = 0;
        for (const o of objects) {
          const r = await scoreAndStore(rpc, o.id, today);
          if (r.status === "scored") scored++;
          else unknown++;
        }
        result = { objects: objects.length, scored, unknown };
        break;
      }
      case "purge":
        result = { searchTermsPurged: await call<number>(rpc, "growth_purge_search_terms", { p_days: 395 }) };
        break;
      case "lifecycle":
        result = await runLifecycleCycle();
        break;
    }
    await call(rpc, "growth_api_audit", { p: { verb: `cron:${job}`, outcome: "ok", http_status: 200, detail: { date } } }).catch(() => undefined);
  } catch (e) {
    await call(rpc, "growth_api_audit", { p: { verb: `cron:${job}`, outcome: "error", http_status: 500, detail: { date } } }).catch(() => undefined);
    console.error("growth cron failed", job, e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return Response.json({ job, error: "failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ job, date, ms: Date.now() - started, result }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
