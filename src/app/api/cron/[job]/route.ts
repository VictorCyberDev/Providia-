import { discover, expire, processQueue, publish } from "@/lib/collector/pipeline";
import { recheckBatch } from "@/lib/collector/observe";
import { runCareerIngest } from "@/lib/launch/ingest/runtime";
import { purgeDeletedAccounts } from "@/lib/accounts";
import { sendReminderEmails } from "@/lib/reminders";
import { purgeOldAnalytics } from "@/lib/analytics-server";
import { cronSecretOk } from "@/lib/collector/cron-auth";

/**
 * Collector jobs, called on a schedule by Supabase (pg_cron) with the CRON_SECRET bearer token.
 *   discover: queue new posts from opportunity feeds and one web search
 *   process:  confirm queued posts on their official pages and save listings (about 6-10 per call)
 *   daily:    retire closed listings, rebuild the site if anything changed, delete accounts past their grace period,
 *             send deadline reminder emails (and the weekly digest on Mondays)
 *   recheck:  fetch the known official pages of the most urgent live listings through the SSRF-safe fetcher
 *             (src/lib/sources/safe-fetch.ts), record each as an M3 source snapshot with observed facts, change events,
 *             fact-level review flags and source health (public.source_record_recheck), and advance a listing's last-verified
 *             date only when its deadline is still on the page and nothing material changed. Never verifies a cycle.
 *   emails:   reminder emails only; ?digest=1 sends the digest too (for testing)
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const JOBS = ["discover", "process", "daily", "publish", "emails", "recheck", "career-ingest"] as const;
type Job = (typeof JOBS)[number];

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  // Constant-time, fixed-length comparison (a plain !== leaks how many leading characters matched). PUB-02.
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (!JOBS.includes(job as Job)) return new Response("Not found", { status: 404 });
  const t = Date.now();
  let result: unknown;
  switch (job as Job) {
    case "discover":
      result = await discover();
      break;
    case "process":
      result = await processQueue(240_000);
      break;
    case "daily":
      result = {
        expired: await expire(),
        publish: await publish(),
        accountsDeleted: await purgeDeletedAccounts(),
        emails: await sendReminderEmails().catch((e: unknown) => ({ error: String(e) })),
        analyticsPurged: await purgeOldAnalytics().catch(() => false),
      };
      break;
    case "emails":
      result = await sendReminderEmails({ forceDigest: new URL(request.url).searchParams.get("digest") === "1", deadlineMs: 240_000 });
      break;
    case "publish":
      result = { publish: await publish(true) };
      break;
    case "career-ingest":
      result = await runCareerIngest();
      break;
    case "recheck":
      result = await recheckBatch(8, 240_000);
      break;
  }
  return Response.json({ job, ms: Date.now() - t, result }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
