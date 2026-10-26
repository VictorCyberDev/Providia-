import { DEMO_TODAY } from "@/data";
import { SITE_URL } from "@/lib/config";
import { compileDay } from "@/lib/authority/compile-day";
import { supabasePort } from "@/lib/authority/store";
import { freshnessJob } from "@/lib/authority/freshness-job";
import { adminDb } from "@/lib/collector/db";
import { cronSecretOk } from "@/lib/growth/auth";
import { productionAdapters, productionStore } from "@/lib/distribution/runtime";
import { runDistribution } from "@/lib/distribution/worker";
import { loadDemand, loadNewsroomInput } from "@/lib/today/source";

/**
 * Authority / Today / Distribution jobs, called by Supabase pg_cron (migration 0074) or any scheduler with the CRON_SECRET bearer,
 * the same convention as /api/cron/[job]. NOT GitHub Actions. Every job is idempotent.
 *   compile:    compile today's Providia Today edition and newsroom items from verified data; the planner decides create / update /
 *               skip, the database refuses unsourced or untraced content; queue distribution jobs for what changed. Only the current
 *               UTC day can be compiled (a past day is never rebuilt from today's data). ?dry=1 plans without writing.
 *   distribute: claim due distribution jobs (SKIP LOCKED) and hand them to their channel adapters; records only what happened.
 *   freshness:  report published assets whose underlying facts changed (needs_update) or have not been re-checked in time (stale).
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const JOBS = ["compile", "distribute", "freshness"] as const;
type Job = (typeof JOBS)[number];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const noStore = { "Cache-Control": "no-store" };

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (!(JOBS as readonly string[]).includes(job)) return new Response("Not found", { status: 404 });
  const started = Date.now();
  const q = new URL(request.url).searchParams;
  const today = new Date().toISOString().slice(0, 10);
  try {
    let result: unknown;
    switch (job as Job) {
      case "compile": {
        const date = q.get("date") ?? today;
        if (!ISO.test(date) || date !== today) return Response.json({ job, error: "an edition can only be compiled for the current UTC day" }, { status: 400, headers: noStore });
        const demand = await loadDemand();
        const report = await compileDay(date, { port: supabasePort(adminDb()), store: productionStore(), siteUrl: SITE_URL, dryRun: q.get("dry") === "1", demand });
        result = report;
        break;
      }
      case "distribute": {
        const store = productionStore();
        const adapters = productionAdapters(store);
        const report = await runDistribution({ store, adapters, worker: `cron-${started}`, limit: 20, leaseSeconds: 600 });
        result = { ...report, adapters: Object.fromEntries(Object.values(adapters).map((a) => [a.channel, a.status()])) };
        break;
      }
      case "freshness":
        result = await freshnessJob(adminDb(), loadNewsroomInput(DEMO_TODAY));
        break;
    }
    return Response.json({ job, ms: Date.now() - started, result }, { headers: noStore });
  } catch (e) {
    console.error("authority cron failed", job, e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return Response.json({ job, error: "failed" }, { status: 500, headers: noStore });
  }
}

export const GET = run;
export const POST = run;
