/**
 * The ONLY database door the growth interface has. It can call a fixed allowlist of SQL functions and nothing else: no table
 * access, no other RPC. Those functions are owned by the growth_owner role, which holds privileges on growth_* tables only
 * (migrations 0065-0069; asserted in tests/sql/growth-core.sql). Two layers: this allowlist in code, the grants in SQL.
 */
export interface RpcResult {
  data: unknown;
  error: { message: string; code?: string } | null;
}
export type GrowthRpc = (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;

/** Verbs the HTTP operator API may call. */
export const OPERATOR_RPC = [
  "growth_api_start_run", "growth_api_checkpoint_run", "growth_api_read_state", "growth_api_record_signal", "growth_api_upsert_demand_object",
  "growth_api_record_observation", "growth_api_set_score", "growth_api_record_decision", "growth_api_explain_decision",
  "growth_api_list_signals", "growth_api_list_demand_objects", "growth_api_list_observations", "growth_api_create_content_asset",
  "growth_api_create_content_version", "growth_api_approve_content_version", "growth_api_record_internal_link",
  "growth_api_enqueue_distribution_job", "growth_api_next_distribution_jobs", "growth_api_record_distribution_result",
  "growth_api_upsert_partner", "growth_api_record_outreach", "growth_api_record_hypothesis", "growth_api_record_experiment",
  "growth_api_record_experiment_outcome", "growth_api_record_referral_event", "growth_api_audit", "growth_api_rate_count",
] as const;

/** Read-only sensing aggregates and one purge, used only by the cron route (CRON_SECRET), never by the operator token. */
export const CRON_ONLY_RPC = [
  "growth_sense_available", "growth_sense_events", "growth_sense_pages", "growth_sense_referrers", "growth_sense_user_state",
  "growth_sense_referrals", "growth_sense_learning", "growth_sense_search_terms", "growth_purge_search_terms",
] as const;

export function guardRpc(inner: GrowthRpc, allowed: readonly string[]): GrowthRpc {
  const set = new Set(allowed);
  return (fn, args) => {
    if (!set.has(fn)) throw new Error(`growth: rpc ${fn} is not allowed`);
    return inner(fn, args);
  };
}

/** Service-role RPC against the real database. The service key never leaves the server. */
import { retryClockSkew } from "@/lib/resilience/retry";

export async function defaultRpc(): Promise<GrowthRpc> {
  const { adminDb } = await import("@/lib/collector/db");
  const db = adminDb();
  return async (fn, args) =>
    retryClockSkew(async () => {
      const { data, error } = await db.rpc(fn, args);
      return { data, error: error ? { message: error.message, code: error.code } : null };
    });
}

export async function operatorRpc(): Promise<GrowthRpc> {
  return guardRpc(await defaultRpc(), OPERATOR_RPC);
}
export async function cronRpc(): Promise<GrowthRpc> {
  return guardRpc(await defaultRpc(), [...OPERATOR_RPC, ...CRON_ONLY_RPC]);
}

/** Unwrap an RPC result or throw its message. */
export async function call<T = unknown>(rpc: GrowthRpc, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new GrowthDbError(error.message, error.code);
  return data as T;
}

export class GrowthDbError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}
