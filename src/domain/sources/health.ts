import type { HealthState, RedirectScope, SourceEventType } from "./types";

/**
 * Source health / recovery state machine. Pure. The database re-checks the invariants it can (consecutive failures,
 * allowed state per redirect scope) in public.source_record_recheck, so a bug here cannot silently mark a source
 * unavailable early.
 *
 * Principles:
 *  - A failing source never erases anything. Snapshots are append-only and the last-known-good snapshot pointer only
 *    moves forward on an accepted, readable observation.
 *  - One failure is a blip (degraded). Three consecutive failures mean unavailable (matches migration 0037).
 *  - Facts are accepted only from an available page on the same site. A redirect to another site is never read.
 *  - Returning to healthy never restores strict verification. That stays an editorial decision.
 */

export const UNAVAILABLE_AFTER = 3;

export type HealthObservation = {
  available: boolean;
  redirect: RedirectScope;
  /** Consecutive failed observations BEFORE this one. */
  failuresBefore: number;
  /** The cycle is no longer live (closed, expired, archived, withdrawn): there is nothing left to watch. */
  cycleEnded?: boolean;
};

export type HealthTransition = {
  next: HealthState;
  consecutiveFailures: number;
  events: SourceEventType[];
  /** Whether facts read from this observation may be stored and compared. */
  factsAccepted: boolean;
  /** Status to mirror on opportunity_sources (M3), or null to leave it as it is. */
  m3Status: "active" | "unavailable" | "redirected" | null;
  /** True when this snapshot becomes the new last-known-good. */
  advanceLastKnownGood: boolean;
};

export function nextHealth(prev: HealthState | null, obs: HealthObservation): HealthTransition {
  const was: HealthState = prev ?? "healthy";
  if (obs.cycleEnded) {
    return { next: "expired", consecutiveFailures: obs.failuresBefore, events: was === "expired" ? [] : ["expired"], factsAccepted: false, m3Status: null, advanceLastKnownGood: false };
  }

  if (obs.redirect === "cross_site") {
    // The page we were sent to is not the source we know. Not read, not trusted; counts as a failed observation.
    return {
      next: "redirected",
      consecutiveFailures: obs.failuresBefore + 1,
      events: was === "redirected" ? [] : ["redirected"],
      factsAccepted: false,
      m3Status: "redirected",
      advanceLastKnownGood: false,
    };
  }

  if (!obs.available) {
    const failures = obs.failuresBefore + 1;
    if (failures >= UNAVAILABLE_AFTER) {
      return { next: "unavailable", consecutiveFailures: failures, events: was === "unavailable" ? [] : ["source_unavailable"], factsAccepted: false, m3Status: "unavailable", advanceLastKnownGood: false };
    }
    return { next: "degraded", consecutiveFailures: failures, events: was === "degraded" ? [] : ["degraded"], factsAccepted: false, m3Status: null, advanceLastKnownGood: false };
  }

  if (obs.redirect === "same_site_permanent") {
    return { next: "replaced", consecutiveFailures: 0, events: was === "replaced" ? [] : ["replaced"], factsAccepted: true, m3Status: "active", advanceLastKnownGood: true };
  }
  if (obs.redirect === "same_site_temporary") {
    return { next: "redirected", consecutiveFailures: 0, events: was === "redirected" ? [] : ["redirected"], factsAccepted: true, m3Status: "active", advanceLastKnownGood: true };
  }

  // Available, no redirect.
  if (was === "unavailable" || was === "expired") {
    return { next: "restored", consecutiveFailures: 0, events: ["source_restored"], factsAccepted: true, m3Status: "active", advanceLastKnownGood: true };
  }
  return { next: "healthy", consecutiveFailures: 0, events: [], factsAccepted: true, m3Status: "active", advanceLastKnownGood: true };
}

/** Classify the redirect chain of a fetch. Pure. `permanent` = every hop was 301/308. */
export function classifyRedirect(originalUrl: string, finalUrl: string, hops: Array<{ status: number }>, sameSite: (a: string, b: string) => boolean, sameNormalized: boolean): RedirectScope {
  if (!hops.length || sameNormalized) return "none";
  if (!sameSite(originalUrl, finalUrl)) return "cross_site";
  return hops.every((h) => h.status === 301 || h.status === 308) ? "same_site_permanent" : "same_site_temporary";
}

/** Is the source trustworthy enough to cite right now? Used by explainers; stale means the recheck cannot confirm it. */
export function isCitable(state: HealthState): boolean {
  return state === "healthy" || state === "restored" || state === "redirected" || state === "replaced" || state === "degraded";
}
