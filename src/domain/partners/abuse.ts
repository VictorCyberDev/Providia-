/**
 * Referral anti-abuse rules (M23), mirrored in migration 0075 (referral_attach, referral_record_network). No fingerprinting:
 * the only network signal is the keyed one-way code the free-trial flow already uses (src/lib/trial.ts), compared for equality.
 *
 *  - self-referral: never attributed.
 *  - velocity: more than `velocity24h` sign-ups for one referrer in 24 hours -> the newest are HELD.
 *  - network cap: more than `maxPerNetwork` accounts of one referrer on one network -> the extra ones are HELD.
 *  - same network as the referrer's own trial claim -> HELD.
 *  - unknown network (no code recorded) is unknown, not suspicious: nothing is held because of it.
 *  - HELD accounts are not counted, not activated and not rewarded until a person releases them.
 *
 * Campuses share networks, so the network rules are per referrer: two different referrers on one campus never affect each other.
 */
export const DEFAULT_LIMITS = { velocity24h: 30, maxPerNetwork: 2 } as const;
export type Limits = { velocity24h: number; maxPerNetwork: number };
export type HoldReason = "velocity" | "network_cap" | "same_network_as_referrer";

export interface SignupFacts {
  referrerId: string;
  referredId: string;
  /** Sign-ups this referrer already has in the last 24 hours (not counting this one). */
  referrerSignupsLast24h: number;
}
export function attributionStatusAtSignup(f: SignupFacts, limits: Limits = DEFAULT_LIMITS): { attribute: boolean; status: "pending" | "held"; reason?: HoldReason } {
  if (f.referrerId === f.referredId) return { attribute: false, status: "pending" };
  if (f.referrerSignupsLast24h >= limits.velocity24h) return { attribute: true, status: "held", reason: "velocity" };
  return { attribute: true, status: "pending" };
}

export interface NetworkFacts {
  /** Keyed one-way network code of this account's sign-up, or null when unknown. */
  networkHash: string | null;
  /** The referrer's own recorded trial network code, if any. */
  referrerTrialHash: string | null;
  /** Other pending or activated accounts of the SAME referrer on this network. */
  sameReferrerSameNetwork: number;
  hoursSinceSignup: number;
}
export function networkDecision(f: NetworkFacts, limits: Limits = DEFAULT_LIMITS): { recorded: boolean; hold?: HoldReason; reason?: "no_network" | "too_late" } {
  if (!f.networkHash || f.networkHash.length < 32) return { recorded: false, reason: "no_network" };
  if (f.hoursSinceSignup > 24) return { recorded: false, reason: "too_late" };
  if (f.referrerTrialHash && f.referrerTrialHash === f.networkHash) return { recorded: true, hold: "same_network_as_referrer" };
  if (f.sameReferrerSameNetwork >= limits.maxPerNetwork) return { recorded: true, hold: "network_cap" };
  return { recorded: true };
}

/** Only a person can move an account out of HELD. Release returns it to pending (it still has to activate); reject is final. */
export function reviewTransition(status: "pending" | "held" | "activated" | "rejected", decision: "release" | "reject"): "pending" | "rejected" | null {
  if (decision === "release") return status === "held" ? "pending" : null;
  return status === "held" || status === "pending" ? "rejected" : null;
}
