import { cronSecretOk } from "@/lib/growth/auth";
import { call, cronRpc } from "@/lib/experiments/db";
import { sweepRunning } from "@/lib/experiments/service";

/** Guardrail sweep and purge for experiments, called by pg_cron with the CRON_SECRET bearer token. A sweep can only STOP a failing experiment. */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (job !== "sweep" && job !== "purge") return new Response("Not found", { status: 404 });
  const rpc = await cronRpc();
  const result = job === "sweep" ? await sweepRunning(rpc) : await call(rpc, "experiments_api_purge", { p: {} });
  return Response.json({ ok: true, job, result }, { headers: { "Cache-Control": "no-store" } });
}
export const GET = run;
export const POST = run;
