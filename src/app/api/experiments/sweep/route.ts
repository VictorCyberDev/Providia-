import { cronSecretOk } from "@/lib/growth/auth";
import { call, cronRpc } from "@/lib/experiments/db";
import { sweepRunning } from "@/lib/experiments/service";

/**
 * Guardrail sweep (M28), called by Supabase pg_cron (CRON_SECRET bearer; NOT GitHub Actions). Evaluates every running
 * experiment, so a breached guardrail, a sample ratio mismatch or corrupt counts stops it automatically. It never ships
 * anything: shipping is a recorded decision. ?purge=1 also deletes raw rows of experiments that ended over 395 days ago.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(request: Request) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const rpc = await cronRpc();
  const sweep = await sweepRunning(rpc);
  const purge = new URL(request.url).searchParams.get("purge") === "1" ? await call(rpc, "experiments_api_purge", { p: {} }) : undefined;
  return Response.json({ ok: true, ...sweep, ...(purge ? { purge } : {}) }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
