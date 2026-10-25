/**
 * The ONLY database door of the experiments code: a fixed allowlist of SQL functions (migrations 0083-0084), all owned by the
 * experiments_owner role, which holds privileges on experiment_* and a few growth_* tables only (asserted in
 * tests/sql/experiments-grants.sql). Two layers: this allowlist in code, the grants in SQL. There is no table access here.
 */
import { call, defaultRpc, guardRpc, type GrowthRpc } from "@/lib/growth/db";

export type { GrowthRpc as ExperimentsRpc };
export { call };

/** Verbs the operator HTTP API (and the admin API) may call. */
export const OPERATOR_RPC = [
  "experiments_api_define", "experiments_api_start", "experiments_api_stop", "experiments_api_get", "experiments_api_get_analysis",
  "experiments_api_counts", "experiments_api_save_analysis", "experiments_api_record_decision", "experiments_api_list", "experiments_api_learned",
  "experiments_api_audit", "experiments_api_rate_count",
] as const;

/** The anonymous-facing endpoints may only read the assignment config and write idempotent exposure / metric rows. */
export const PUBLIC_RPC = ["experiments_api_running_config", "experiments_api_log_exposure", "experiments_api_record_metric"] as const;

/** Cron: evaluate running experiments (auto-stop on guardrails) and purge old raw rows. */
export const CRON_RPC = [
  "experiments_api_list", "experiments_api_get", "experiments_api_counts", "experiments_api_save_analysis", "experiments_api_audit", "experiments_api_purge",
] as const;

export const operatorRpc = async (): Promise<GrowthRpc> => guardRpc(await defaultRpc(), OPERATOR_RPC);
export const publicRpc = async (): Promise<GrowthRpc> => guardRpc(await defaultRpc(), PUBLIC_RPC);
export const cronRpc = async (): Promise<GrowthRpc> => guardRpc(await defaultRpc(), CRON_RPC);
/** Server code in other workstreams that records a metric event for the current subject. */
export const metricRpc = async (): Promise<GrowthRpc> => guardRpc(await defaultRpc(), ["experiments_api_running_config", "experiments_api_record_metric"]);
