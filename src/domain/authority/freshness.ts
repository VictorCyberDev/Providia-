import type { FactKind, FactSnapshot } from "./types";

/**
 * Freshness policy (M20). An asset references the fingerprint of every fact it was compiled from.
 *   needs_update  a referenced fact changed (new fingerprint) or no longer exists: the asset says something that may be wrong now
 *   stale         nothing changed, but a referenced fact was last checked longer ago than the policy allows for its kind
 *   fresh         neither
 * `today` is passed in; nothing reads the clock.
 */
export interface FreshnessPolicy {
  /** Days a fact of this kind may go without a re-check before an asset resting on it is stale. null = never ages. */
  maxAgeDays: Record<FactKind, number | null>;
}

export const DEFAULT_FRESHNESS: FreshnessPolicy = {
  maxAgeDays: { opportunity_fact: 30, change_event: 120, career_framework: 400, course: 400, path: 400, simulation: 400, demand_object: 14, authority_asset: null },
};

export interface StoredFactRef {
  ref: string;
  kind: FactKind;
  fingerprint: string;
  checkedAt: string | null;
}

export type FreshnessState = "fresh" | "stale" | "needs_update";

export interface FreshnessReport {
  state: FreshnessState;
  changed: string[];
  missing: string[];
  aged: string[];
  reasons: string[];
}

const dayNo = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

export function assessFreshness(stored: StoredFactRef[], current: ReadonlyMap<string, FactSnapshot>, today: string, policy: FreshnessPolicy = DEFAULT_FRESHNESS): FreshnessReport {
  const changed: string[] = [];
  const missing: string[] = [];
  const aged: string[] = [];
  for (const s of stored) {
    const now = current.get(s.ref);
    if (!now) {
      missing.push(s.ref);
      continue;
    }
    if (now.fingerprint !== s.fingerprint) {
      changed.push(s.ref);
      continue;
    }
    const max = policy.maxAgeDays[s.kind];
    const checked = now.checkedAt ?? s.checkedAt;
    if (max !== null && checked && dayNo(today) - dayNo(checked) > max) aged.push(s.ref);
  }
  const reasons = [
    ...changed.map((r) => `${r} changed since this version was compiled`),
    ...missing.map((r) => `${r} no longer exists in the source data`),
    ...aged.map((r) => `${r} was last checked more than the allowed number of days ago`),
  ];
  const state: FreshnessState = changed.length || missing.length ? "needs_update" : aged.length ? "stale" : "fresh";
  return { state, changed, missing, aged, reasons };
}
