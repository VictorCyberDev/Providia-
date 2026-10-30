import { cronSecretOk } from "@/lib/growth/auth";
import { adminDb } from "@/lib/collector/db";
import { llmConfig } from "@/lib/growth-os/llm";
import { DEFAULT_QUOTAS, runGrowthIntelligence } from "@/lib/growth-os/worker";

/** Daily growth intelligence run. Bearer CRON_SECRET only (404 otherwise). Called at 05:30 UTC (06:30 Africa/Lagos) by .github/workflows/growth-intelligence.yml. */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(request: Request) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const r = await runGrowthIntelligence(adminDb(), { trigger: "schedule", llm: llmConfig(), quotas: DEFAULT_QUOTAS });
  return Response.json({ ok: !r.error, runId: r.runId, error: r.error, created: r.stats?.created ?? 0 }, { status: r.error ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
export const GET = run;
export const POST = run;
