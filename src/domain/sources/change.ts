import { OBSERVED_FACT_KEYS, type CanonicalFacts, type ChangeAssessment, type ChangeKind, type ChangeType, type DetectedChange, type FactSet, type Materiality, type ObservedFactKey } from "./types";

/**
 * Pure change detector: previous observation vs current observation -> typed change events.
 *
 * FACT-LEVEL INVALIDATION. Each change kind has an explicit rule naming the only facts it puts under review. A deadline
 * change reviews `deadline`; it does not touch `application_url`, `opens_on` or `status`. A page that merely stops
 * showing a fact (a redesign) is recorded as `fact_unobserved` (minor) and invalidates nothing: absence of text is not
 * evidence that the fact changed.
 */
export const INVALIDATION_RULES: Record<ChangeKind, { changeType: ChangeType; materiality: Materiality; affects: ObservedFactKey[] }> = {
  deadline_changed: { changeType: "deadline", materiality: "material", affects: ["deadline"] },
  deadline_mismatch: { changeType: "deadline", materiality: "material", affects: ["deadline"] },
  opens_on_changed: { changeType: "other", materiality: "material", affects: ["opens_on"] },
  opens_on_mismatch: { changeType: "other", materiality: "material", affects: ["opens_on"] },
  closed: { changeType: "closed", materiality: "material", affects: ["status"] },
  reopened: { changeType: "opened", materiality: "material", affects: ["status"] },
  status_mismatch: { changeType: "closed", materiality: "material", affects: ["status"] },
  application_url_changed: { changeType: "application_url", materiality: "material", affects: ["application_url"] },
  application_url_mismatch: { changeType: "application_url", materiality: "material", affects: ["application_url"] },
  application_url_removed: { changeType: "application_url", materiality: "material", affects: ["application_url"] },
  fact_unobserved: { changeType: "other", materiality: "minor", affects: [] },
};

export type DetectInput = {
  /** Facts from the last-known-good snapshot of this source, or null when this is the first accepted observation. */
  previous: FactSet | null;
  current: FactSet;
  /** What Providia currently states for the cycle. Compared only the first time a fact is observed from this source. */
  canonical?: CanonicalFacts;
  /** Fact keys the cycle's current strict verification rests on. Empty/undefined when not strictly verified. */
  verifiedFactKeys?: readonly string[];
};

const urlKey = (v: string | null | undefined) => (v ?? "").replace(/\/+$/, "");

function make(kind: ChangeKind, factKey: ObservedFactKey, oldValue: string | null, newValue: string | null, reason: string, verified: readonly string[]): DetectedChange {
  const rule = INVALIDATION_RULES[kind];
  return {
    kind,
    factKey,
    changeType: rule.changeType,
    oldValue,
    newValue,
    materiality: rule.materiality,
    affectedFactKeys: [...rule.affects],
    verificationImpact: rule.affects.filter((k) => verified.includes(k)),
    reason,
  };
}

export function detectChanges({ previous, current, canonical = {}, verifiedFactKeys = [] }: DetectInput): ChangeAssessment {
  const changes: DetectedChange[] = [];
  const verified = verifiedFactKeys;

  for (const key of OBSERVED_FACT_KEYS) {
    const now = current.facts[key]?.value ?? null;
    const was = previous?.facts[key]?.value ?? null;
    const nowAmbiguous = current.ambiguous.includes(key);
    const wasAmbiguous = previous?.ambiguous.includes(key) ?? false;

    // Ambiguous now: nothing can be compared. Not a change, not a confirmation.
    if (nowAmbiguous) continue;

    if (previous && (was !== null || wasAmbiguous)) {
      if (now === null) {
        if (was !== null) {
          if (key === "application_url") changes.push(make("application_url_removed", key, was, null, "The application link is no longer on the page", verified));
          else changes.push(make("fact_unobserved", key, was, null, `${key} is no longer stated on the page (not treated as a change to the fact)`, verified));
        }
        continue;
      }
      if (was === now) continue;
      if (was === null) {
        // Was ambiguous before and is now stated once: the fact became knowable. Compare with canonical below.
      } else {
        if (key === "deadline") changes.push(make("deadline_changed", key, was, now, `Deadline on the page changed from ${was} to ${now}`, verified));
        else if (key === "opens_on") changes.push(make("opens_on_changed", key, was, now, `Opening date on the page changed from ${was} to ${now}`, verified));
        else if (key === "application_url") changes.push(make("application_url_changed", key, was, now, "The application link changed", verified));
        else if (key === "status") changes.push(make(now === "closed" ? "closed" : "reopened", key, was, now, now === "closed" ? "The page now says applications are closed" : "The page now says applications are open", verified));
        continue;
      }
    }

    // First time this fact is read from this source: compare with what Providia currently states.
    if (now === null) continue;
    const canon = canonical[key];
    if (canon === undefined) continue;
    if (key === "status") {
      if (now === "closed" && canon !== null && canon !== "closed") changes.push(make("status_mismatch", key, canon, now, "The source says applications are closed but Providia lists the opportunity as open", verified));
      continue;
    }
    if (canon === null) continue; // Providia states nothing to contradict
    const same = key === "application_url" ? urlKey(canon) === urlKey(now) : canon === now;
    if (same) continue;
    if (key === "deadline") changes.push(make("deadline_mismatch", key, canon, now, `The source states ${now}; Providia states ${canon}`, verified));
    else if (key === "opens_on") changes.push(make("opens_on_mismatch", key, canon, now, `The source states ${now}; Providia states ${canon}`, verified));
    else if (key === "application_url") changes.push(make("application_url_mismatch", key, canon, now, "The source's application link differs from the one Providia lists", verified));
  }

  const review = new Set<ObservedFactKey>();
  for (const c of changes) if (c.materiality === "material" || c.materiality === "critical") for (const k of c.affectedFactKeys) review.add(k);
  return { changes, reviewFactKeys: OBSERVED_FACT_KEYS.filter((k) => review.has(k)), meaningful: changes.some((c) => c.materiality === "material" || c.materiality === "critical") };
}
