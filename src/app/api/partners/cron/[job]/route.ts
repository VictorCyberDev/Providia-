import { cronSecretOk } from "@/lib/growth/auth";
import { backendReady, json } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";
import { processAmbassadorNotifications } from "@/lib/partners/notifications";
import { evaluateBatch } from "@/lib/referral/service";

/**
 * Scheduled jobs for M23/M24, called by Supabase pg_cron (or any scheduler) with the CRON_SECRET bearer, the same convention as /api/cron/[job].
 * NOT GitHub Actions. See docs/integration/partners.md for the pg_cron line.
 *   evaluate        re-run the deterministic activation / outcome rules for pending and activated referred accounts (idempotent)
 *   notifications   recovery worker for the ambassador mail outbox (0138): sends anything due, retries with backoff, alerts on permanent failure
 * Anything else, or a missing/wrong secret, answers 404.
 */
export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (job !== "evaluate" && job !== "notifications") return new Response("Not found", { status: 404 });
  if (!backendReady()) return json({ ok: false, error: "offline" }, 503);
  const started = Date.now();
  if (job === "notifications") {
    const report = await processAmbassadorNotifications({ limit: 50, sweep: true });
    return json({ ok: true, job, report: { ...report, results: report.results.map((r) => ({ event: r.event, outcome: r.outcome, error: r.error ?? null })) }, ms: Date.now() - started });
  }
  const report = await evaluateBatch(await partnersRpc(), 500);
  return json({ ok: true, job, report, ms: Date.now() - started });
}
export const GET = POST;
