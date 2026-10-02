import { discover, expire, processQueue, publish } from "@/lib/collector/pipeline";
import { purgeDeletedAccounts } from "@/lib/accounts";

/**
 * Collector jobs, called on a schedule by Supabase (pg_cron) with the CRON_SECRET bearer token.
 *   discover: queue new posts from opportunity feeds and one web search
 *   process:  confirm queued posts on their official pages and save listings (about 6-10 per call)
 *   daily:    retire closed listings, rebuild the site if anything changed, delete accounts past their grace period
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const JOBS = ["discover", "process", "daily", "publish"] as const;
type Job = (typeof JOBS)[number];

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not found", { status: 404 });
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
      result = { expired: await expire(), publish: await publish(), accountsDeleted: await purgeDeletedAccounts() };
      break;
    case "publish":
      result = { publish: await publish(true) };
      break;
  }
  return Response.json({ job, ms: Date.now() - t, result }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
