import { operatorRpc } from "@/lib/growth/db";
import { handleGrowthRequest } from "@/lib/growth/handler";

/**
 * Growth operator API (M18). Narrow verbs for an EXTERNAL scheduled operator (ChatGPT Scheduled Tasks or any scheduler):
 *   POST /api/growth/<verb>      write verbs (need an Idempotency-Key header) and read verbs
 *   GET  /api/growth/<verb>      read verbs only (read_state, resume, list_*, explain_decision, demand_report ...)
 * Authenticated with GROWTH_OPERATOR_TOKEN (Bearer, constant-time). 404 when the token is unset, short or wrong. The operator
 * can reach growth_* tables only, through allowlisted SQL functions; see docs/GROWTH_RUNTIME.md.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request, { params }: { params: Promise<{ verb: string }> }) {
  const { verb } = await params;
  // The token is checked inside handleGrowthRequest before anything else; build the DB door lazily so an unauthenticated call never touches it.
  const token = process.env.GROWTH_OPERATOR_TOKEN;
  if (!token) return new Response("Not found", { status: 404 });
  let rpc: Awaited<ReturnType<typeof operatorRpc>> | null = null;
  const lazy = async (fn: string, args: Record<string, unknown>) => {
    rpc ??= await operatorRpc();
    return rpc(fn, args);
  };
  return handleGrowthRequest(request, verb, { rpc: lazy, token });
}

export const GET = run;
export const POST = run;
