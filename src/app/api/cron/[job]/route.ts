import { discover, expire, processQueue } from "@/lib/collector/pipeline";
import { recheckBatch } from "@/lib/collector/observe";
import { runCareerIngest } from "@/lib/launch/ingest/runtime";
import { purgeDeletedAccounts } from "@/lib/accounts";
import { sendReminderEmails } from "@/lib/reminders";
import { purgeOldAnalytics } from "@/lib/analytics-server";
import { cronSecretOk } from "@/lib/collector/cron-auth";
import { runLifecycleCycle } from "@/lib/growth-os/lifecycle-delivery";

/**
 * Collector jobs, called on a schedule by Supabase (pg_cron) with the CRON_SECRET bearer token.
 * Catalogue publication is runtime-backed: accepted/expired rows become public directly from Supabase,
 * so neither the daily job nor the compatibility publish endpoint triggers a Vercel rebuild.
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const JOBS = ["discover", "process", "daily", "publish", "emails", "recheck", "career-ingest", "lifecycle"] as const;
type Job = (typeof JOBS)[number];
const runtimePublication = "runtime catalogue live; no rebuild required";

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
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
        publish: runtimePublication,
        accountsDeleted: await purgeDeletedAccounts(),
        emails: await sendReminderEmails().catch((e: unknown) => ({ error: String(e) })),
        analyticsPurged: await purgeOldAnalytics().catch(() => false),
      };
      break;
    case "emails":
      result = await sendReminderEmails({ forceDigest: new URL(request.url).searchParams.get("digest") === "1", deadlineMs: 240_000 });
      break;
    case "publish":
      result = { publish: runtimePublication };
      break;
    case "career-ingest":
      result = await runCareerIngest();
      break;
    case "recheck":
      result = await recheckBatch(8, 240_000);
      break;
    case "lifecycle":
      result = await runLifecycleCycle();
      break;
  }
  return Response.json({ job, ms: Date.now() - t, result }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
