import { operatorRpc } from "@/lib/experiments/db";
import { handleExperimentsRequest } from "@/lib/experiments/handler";

/**
 * Experiments operator API (M28). Narrow verbs, authenticated with GROWTH_OPERATOR_TOKEN (Bearer, constant-time; 404 when unset,
 * short or wrong). Writes need an Idempotency-Key and are audited; an experiment cannot start without a pre-registered
 * hypothesis, primary metric, guardrail, minimum sample and duration. See docs/EXPERIMENTS.md.
 *   POST define_experiment | start_experiment | stop_experiment | evaluate_experiment | record_decision
 *   GET|POST list_experiments | get_experiment | learned
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request, { params }: { params: Promise<{ verb: string }> }) {
  const { verb } = await params;
  const token = process.env.GROWTH_OPERATOR_TOKEN;
  if (!token) return new Response("Not found", { status: 404 });
  let rpc: Awaited<ReturnType<typeof operatorRpc>> | null = null;
  const lazy = async (fn: string, args: Record<string, unknown>) => {
    rpc ??= await operatorRpc();
    return rpc(fn, args);
  };
  return handleExperimentsRequest(request, verb, { rpc: lazy, token });
}

export const GET = run;
export const POST = run;
