import { adminOnly, noStore } from "@/lib/admin-server";
import { operatorRpc } from "@/lib/experiments/db";
import { learnedReadModel, listExperiments } from "@/lib/experiments/service";

/**
 * Read-only admin view of experiments (M28): status, hypotheses, guardrails, latest analysis, outcomes, decisions, and the
 * "what we learned" read model. Same admin check as the other /api/admin routes (signed in, email in ADMIN_EMAILS). GET only:
 * there is no write path from the admin page.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await adminOnly(request);
  if ("error" in guard) return guard.error;
  try {
    const rpc = await operatorRpc();
    const status = new URL(request.url).searchParams.get("status") ?? undefined;
    const ok = status && ["planned", "running", "stopped", "completed"].includes(status) ? status : undefined;
    const [list, learned] = await Promise.all([listExperiments(rpc, { status: ok, limit: 200 }), learnedReadModel(rpc)]);
    return Response.json({ experiments: list.experiments, learned }, { headers: noStore });
  } catch {
    return Response.json({ reason: "unavailable" }, { status: 503, headers: noStore });
  }
}
