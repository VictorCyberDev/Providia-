import { scoreDemandObject, type ObservationMetric, type ScoredObservation } from "@/domain/growth/score";
import { call, type GrowthRpc } from "./db";
import { deriveIdempotencyKey } from "./canonical";

interface ObservationRow {
  id: string;
  metric: ObservationMetric;
  value: number;
  distinctUsers: number | null;
  observedOn: string;
  source: string;
}

export type ScoreRunResult = { status: "scored"; score: number; breakdown: unknown } | { status: "unknown"; reason: "no_observations_in_window" };

/** Compute the explainable score for one demand object from its stored observations and persist it. No observations means unknown, not zero. */
export async function scoreAndStore(rpc: GrowthRpc, demandObjectId: string, asOf: string): Promise<ScoreRunResult> {
  const rows = await call<ObservationRow[]>(rpc, "growth_api_list_observations", { p: { demand_object_id: demandObjectId, limit: 2000 } });
  const obs: ScoredObservation[] = rows.map((r) => ({ id: r.id, metric: r.metric, value: Number(r.value), distinctUsers: r.distinctUsers, observedOn: String(r.observedOn).slice(0, 10), source: r.source }));
  const breakdown = scoreDemandObject(obs, asOf);
  if (!breakdown) return { status: "unknown", reason: "no_observations_in_window" };
  const body = { demand_object_id: demandObjectId, score: breakdown.total, breakdown };
  await call(rpc, "growth_api_set_score", { p_key: deriveIdempotencyKey("score", body), p: body });
  return { status: "scored", score: breakdown.total, breakdown };
}
