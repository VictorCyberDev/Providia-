import { isIso2, located, mergeLocated } from "@/domain/context/location";
import type { Located } from "@/domain/context/types";
import type { Profile } from "@/lib/store";

/**
 * Pure helpers that keep the client profile and the server `profiles` row in step (migration 0138).
 * No network, no React, so each rule is unit-tested. sync.ts is the only caller that talks to Supabase.
 */
type Facts = NonNullable<Profile["locationFacts"]>;
type FactKey = keyof Facts;

const toLocated = (value: string | undefined, f: Facts[FactKey]): Located | null => (value && isIso2(value) && f ? located(value, f.source, f.confidence, f.at) : null);

/** The person corrects a location fact. Always wins, always confirmed. */
export function applyUserCorrection(p: Profile, key: "educationCountry" | "residenceCountry", value: string): Profile {
  if (!isIso2(value)) return p;
  const at = new Date().toISOString();
  const facts: Facts = { ...(p.locationFacts ?? {}), [key]: { source: "user", confidence: "confirmed", at } };
  return key === "educationCountry" ? { ...p, country: value, countrySource: "manual", locationFacts: facts } : { ...p, residenceCountry: value, locationFacts: facts };
}

/** A detected country (IP/edge). It can fill a gap as a hint; it can never replace a stored confirmed fact. */
export function applyIpHint(p: Profile, country: string | null | undefined): Profile {
  if (!country || !isIso2(country)) return p;
  const cur = toLocated(p.residenceCountry, p.locationFacts?.residenceCountry);
  const next = mergeLocated(cur, located(country, "ip", "inferred"));
  if (!next || next.value === p.residenceCountry) return p;
  return { ...p, residenceCountry: next.value, locationFacts: { ...(p.locationFacts ?? {}), residenceCountry: { source: next.source, confidence: next.confidence, ...(next.at ? { at: next.at } : {}) } } };
}

/** Payload for the profile_apply_context RPC. Only essential facts, only when there is something to say. */
export function contextPayload(p: Profile): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  const edu = toLocated(p.country, p.locationFacts?.educationCountry) ?? (isIso2(p.country) ? located(p.country, p.countrySource === "ip" ? "ip" : "signup", p.countrySource === "ip" ? "inferred" : "confirmed") : null);
  if (edu) out.educationCountry = { value: edu.value, source: edu.source, confidence: edu.confidence };
  const res = toLocated(p.residenceCountry, p.locationFacts?.residenceCountry);
  if (res) out.residenceCountry = { value: res.value, source: res.source, confidence: res.confidence };
  const cf = p.locationFacts?.citizenshipCountries;
  if (p.citizenshipCountries?.length && cf && cf.source !== "ip") out.citizenshipCountries = { value: p.citizenshipCountries, source: cf.source, confidence: cf.confidence };
  if (p.destinationCountries) out.destinationCountries = p.destinationCountries;
  return Object.keys(out).length ? out : null;
}

export interface ServerProfileRow {
  country?: string | null;
  level?: string | null;
  education_country?: string | null;
  residence_country?: string | null;
  citizenship_countries?: string[] | null;
  destination_countries?: string[] | null;
  location_provenance?: Record<string, { source?: string; confidence?: string; at?: string }> | null;
}

const SOURCES = new Set(["user", "signup", "institution", "ip", "imported"]);
const CONFS = new Set(["confirmed", "inferred", "unknown"]);
const factOf = (r: { source?: string; confidence?: string; at?: string } | undefined): Facts[FactKey] | undefined =>
  r && r.source && SOURCES.has(r.source) && r.confidence && CONFS.has(r.confidence) ? ({ source: r.source, confidence: r.confidence, ...(r.at ? { at: r.at } : {}) } as Facts[FactKey]) : undefined;

/**
 * Bring server-side facts into the device profile (new device, cleared browser, sign-up finished in another tab).
 * Never erases something this device already has; for conflicts the merge rule decides (confirmed beats inferred,
 * the person's own statement beats everything).
 */
export function hydrateFromServer(local: Profile, row: ServerProfileRow | null | undefined): Profile {
  if (!row) return local;
  const prov = row.location_provenance ?? {};
  let next: Profile = { ...local };
  const facts: Facts = { ...(local.locationFacts ?? {}) };

  const srvEdu = row.education_country || row.country || "";
  if (isIso2(srvEdu)) {
    const remote = located(srvEdu, (factOf(prov.educationCountry)?.source ?? "imported"), (factOf(prov.educationCountry)?.confidence ?? "inferred"));
    const cur = toLocated(local.country, facts.educationCountry) ?? (isIso2(local.country) ? located(local.country, local.countrySource === "ip" ? "ip" : "signup", local.countrySource === "ip" ? "inferred" : "confirmed") : null);
    const m = mergeLocated(cur, remote);
    if (m) {
      next = { ...next, country: m.value, countrySource: m.source === "ip" ? "ip" : "manual" };
      facts.educationCountry = { source: m.source, confidence: m.confidence };
    }
  }
  if (isIso2(row.residence_country ?? "")) {
    const m = mergeLocated(toLocated(local.residenceCountry, facts.residenceCountry), located(row.residence_country!, factOf(prov.residenceCountry)?.source ?? "imported", factOf(prov.residenceCountry)?.confidence ?? "inferred"));
    if (m) {
      next.residenceCountry = m.value;
      facts.residenceCountry = { source: m.source, confidence: m.confidence };
    }
  }
  if (!local.citizenshipCountries?.length && row.citizenship_countries?.length) {
    next.citizenshipCountries = row.citizenship_countries.filter(isIso2);
    const cf = factOf(prov.citizenshipCountries);
    if (cf) facts.citizenshipCountries = cf;
  }
  if (!local.destinationCountries?.length && row.destination_countries?.length) next.destinationCountries = row.destination_countries.filter(isIso2);
  if (!local.level && (row.level === "secondary" || row.level === "undergraduate" || row.level === "postgraduate")) next.level = row.level;
  next.locationFacts = facts;
  return next;
}

/**
 * Merge the synced `user_state.profile` into this device's profile. The old behaviour was `{...local, ...remote}`, which let an
 * empty remote value (accounts created before 0138 have country "") wipe a value that exists on this device.
 */
export function mergeRemoteProfile(local: Profile, remote: Partial<Profile> | undefined): Profile {
  if (!remote) return local;
  const out: Record<string, unknown> = { ...local };
  for (const [k, v] of Object.entries(remote)) {
    const empty = v === "" || v === null || v === undefined || (Array.isArray(v) && v.length === 0);
    if (empty && (out[k] !== "" && out[k] !== null && out[k] !== undefined && !(Array.isArray(out[k]) && (out[k] as unknown[]).length === 0))) continue;
    out[k] = v;
  }
  return out as unknown as Profile;
}

/** Existing users: show "We currently use Nigeria as your education country. Is that right?" until confirmed. */
export function educationCountryNeedsConfirmation(p: Profile): boolean {
  if (!isIso2(p.country)) return false;
  const f = p.locationFacts?.educationCountry;
  if (f) return f.confidence !== "confirmed";
  return p.countrySource === "ip";
}
