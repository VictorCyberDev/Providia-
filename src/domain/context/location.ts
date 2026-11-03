import type { Confidence, Located, LocationSource } from "./types";

const RANK: Record<Confidence, number> = { unknown: 0, inferred: 1, confirmed: 2 };
const ISO2 = /^[A-Z]{2}$/;

export const isIso2 = (v: unknown): v is string => typeof v === "string" && ISO2.test(v);

/** An IP-derived value is a hint: it can never be "confirmed", whatever the caller says. */
export function located(value: string, source: LocationSource, confidence: Confidence, at?: string): Located {
  return { value, source, confidence: source === "ip" && confidence === "confirmed" ? "inferred" : confidence, ...(at ? { at } : {}) };
}

/**
 * Merge an incoming fact into the current one.
 *  - A person's own statement (source "user") always wins: corrections are never blocked.
 *  - Nothing a person, sign-up or import said is overwritten by an IP guess, a VPN or a trip abroad.
 *  - Otherwise the more confident fact wins; on a tie the newer one wins.
 * Mirrors public.profile_apply_context in supabase/migrations/0138.
 */
export function mergeLocated(current: Located | null | undefined, incoming: Located | null | undefined): Located | null {
  if (!incoming || !isIso2(incoming.value)) return current ?? null;
  const next = located(incoming.value, incoming.source, incoming.confidence, incoming.at);
  if (!current || !isIso2(current.value)) return next;
  if (next.source === "user") return next;
  // An IP hint may fill a gap or refresh an earlier IP hint; it never replaces what a person, sign-up or import said.
  if (next.source === "ip" && current.source !== "ip") return current;
  if (RANK[next.confidence] > RANK[current.confidence]) return next;
  if (RANK[next.confidence] < RANK[current.confidence]) return current;
  return next;
}

/** Legacy `profile.country` + `countrySource` -> a located fact. Typed in a list = confirmed; IP prefill = inferred. */
export function locatedFromLegacy(country: string | undefined, countrySource: "ip" | "manual" | undefined, at?: string): Located | null {
  if (!isIso2(country)) return null;
  return countrySource === "ip" ? located(country, "ip", "inferred", at) : located(country, "signup", "confirmed", at);
}

/** Shown once to existing users: "We currently use Nigeria as your education country. Is that right?" */
export function needsEducationCountryConfirmation(fact: Located | null): boolean {
  return Boolean(fact && isIso2(fact.value) && fact.confidence !== "confirmed");
}

/** Education country vs institution country: never silently choose, flag it. */
export function educationCountryConflict(education: Located | null, institutionCountry: string | undefined): { conflict: boolean; suggested?: string } {
  if (!education || !isIso2(institutionCountry) || education.value === institutionCountry) return { conflict: false };
  return { conflict: true, suggested: institutionCountry };
}
