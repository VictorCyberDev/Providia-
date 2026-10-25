import { isCitable } from "./health";
import type { FactVerificationState, HealthState } from "./types";

/**
 * Provenance explainer. Pure: takes plain rows (loaded by src/lib/sources/provenance-server.ts) and returns, for every
 * fact of a cycle, what Providia knows, where it came from, when it was last checked, whether it changed, whether it is
 * currently verified and whether the source is healthy. It states only what the rows support. No row means unknown.
 */

export type ProvSource = {
  id: number;
  url: string;
  sourceType: string;
  tier: number;
  isOfficial: boolean;
  /** opportunity_sources.status (M3). */
  status: string;
  lastCheckedAt: string | null;
  lastAvailableAt: string | null;
  health: { state: HealthState; consecutiveFailures: number; staleSince: string | null; lastKnownGoodAt: string | null; lastSuccessAt: string | null } | null;
};
export type ProvEvidence = { id: number; factKey: string; value: unknown; sourceId: number; snapshotId: number | null; evidenceStatus: string; reviewState: string; verifiedAt: string | null; createdAt: string; supersededBy?: number | null };
export type ProvObserved = { snapshotId: number; sourceId: number; factKey: string; value: string; snippet: string | null; fetchedAt: string };
export type ProvChange = { id: number; factKey: string; sourceId: number | null; changeType: string; materiality: string; detectedAt: string; oldValue: unknown; newValue: unknown };
export type ProvFlag = { id: number; factKey: string; state: "open" | "cleared"; reason: string; raisedAt: string; changeEventId: number | null };

export type ProvenanceInput = {
  cycleId: string;
  canonical: Record<string, unknown>;
  sources: ProvSource[];
  evidence: ProvEvidence[];
  observed: ProvObserved[];
  changes: ProvChange[];
  flags: ProvFlag[];
  editorial: { editorialState: string; strictVerified: boolean; verifiedFactKeys: string[] };
};

export type FactSourceRef = {
  sourceId: number;
  url: string;
  tier: number;
  isOfficial: boolean;
  role: "evidence" | "observed";
  snapshotId: number | null;
  /** What this source said, when it said it. */
  statedValue: unknown;
  statedAt: string | null;
  lastChecked: string | null;
  health: HealthState | "unknown";
  agreesWithCanonical: boolean | null;
};

export type FactProvenance = {
  factKey: string;
  /** What Providia currently states (canonical cycle value), or null when it states nothing. */
  value: unknown;
  state: FactVerificationState;
  sources: FactSourceRef[];
  lastChecked: string | null;
  changed: { changed: boolean; lastChangeAt: string | null; lastChangeType: string | null; oldValue: unknown; newValue: unknown };
  /** The worst health among the sources behind this fact. */
  sourceHealth: HealthState | "unknown";
  /** True when no source behind the fact can currently be re-confirmed. */
  stale: boolean;
  openFlags: Array<{ id: number; reason: string; raisedAt: string }>;
  explanation: string[];
};

export type CycleProvenance = { cycleId: string; editorialState: string; strictVerified: boolean; facts: FactProvenance[] };

const ORDER = ["status", "opens_on", "deadline", "funding", "eligibility", "requirements", "language_requirements", "application_url", "official_url", "provider", "programme_kind", "host_country", "levels", "fields", "destinations"];
const SEVERITY: Record<HealthState | "unknown", number> = { healthy: 0, restored: 0, replaced: 1, redirected: 1, degraded: 2, unknown: 3, expired: 4, unavailable: 5 };

const canon = (v: unknown) => (v === undefined ? null : v);
const eq = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

export function explainProvenance(input: ProvenanceInput): CycleProvenance {
  const srcById = new Map(input.sources.map((s) => [s.id, s]));
  const keys = new Set<string>([...input.evidence.map((e) => e.factKey), ...input.observed.map((o) => o.factKey), ...input.changes.map((c) => c.factKey), ...input.flags.map((f) => f.factKey), ...Object.keys(input.canonical)]);
  const orderedKeys = [...keys].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));

  const facts = orderedKeys.map((factKey): FactProvenance => {
    const canonical = canon(input.canonical[factKey]);
    const healthOf = (s: ProvSource | undefined): HealthState | "unknown" => (s?.health?.state ?? (s ? (s.status === "active" ? "healthy" : s.status === "unavailable" ? "unavailable" : s.status === "redirected" ? "redirected" : "expired") : "unknown"));

    // Latest evidence row per source for this fact (append-only history: the newest row speaks for that source).
    const evRows = input.evidence.filter((e) => e.factKey === factKey).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id);
    const supersededIds = new Set(input.evidence.map((e) => e.supersededBy).filter((x): x is number => typeof x === "number"));
    const currentEv = evRows.filter((e) => !supersededIds.has(e.id) && e.evidenceStatus !== "superseded");
    const latestPerSource = new Map<number, ProvEvidence>();
    for (const e of currentEv) if (!latestPerSource.has(e.sourceId)) latestPerSource.set(e.sourceId, e);

    const refs: FactSourceRef[] = [];
    for (const e of latestPerSource.values()) {
      const s = srcById.get(e.sourceId);
      refs.push({ sourceId: e.sourceId, url: s?.url ?? "", tier: s?.tier ?? 4, isOfficial: s?.isOfficial ?? false, role: "evidence", snapshotId: e.snapshotId, statedValue: e.value, statedAt: e.verifiedAt ?? e.createdAt, lastChecked: s?.lastCheckedAt ?? null, health: healthOf(s), agreesWithCanonical: canonical === null ? null : eq(e.value, canonical) });
    }
    const obsLatest = new Map<number, ProvObserved>();
    for (const o of input.observed.filter((x) => x.factKey === factKey).sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt))) if (!obsLatest.has(o.sourceId)) obsLatest.set(o.sourceId, o);
    for (const o of obsLatest.values()) {
      const s = srcById.get(o.sourceId);
      refs.push({ sourceId: o.sourceId, url: s?.url ?? "", tier: s?.tier ?? 4, isOfficial: s?.isOfficial ?? false, role: "observed", snapshotId: o.snapshotId, statedValue: o.value, statedAt: o.fetchedAt, lastChecked: s?.lastCheckedAt ?? null, health: healthOf(s), agreesWithCanonical: canonical === null ? null : eq(o.value, canonical) });
    }

    const openFlags = input.flags.filter((f) => f.factKey === factKey && f.state === "open").map((f) => ({ id: f.id, reason: f.reason, raisedAt: f.raisedAt }));
    const changesForFact = input.changes.filter((c) => c.factKey === factKey).sort((a, b) => Date.parse(b.detectedAt) - Date.parse(a.detectedAt) || b.id - a.id);
    const lastChange = changesForFact.find((c) => c.materiality === "material" || c.materiality === "critical") ?? null;

    const conflicting = currentEv.some((e) => ["conflicting", "unresolved", "withdrawn"].includes(e.evidenceStatus) && e.reviewState !== "rejected");
    const verifiedEv = currentEv.find((e) => e.evidenceStatus === "supported" && e.reviewState === "verified" && e.verifiedAt);
    const reviewedEv = currentEv.find((e) => e.evidenceStatus === "supported" && (e.reviewState === "reviewed" || e.reviewState === "verified"));
    const strictBasis = input.editorial.strictVerified && input.editorial.verifiedFactKeys.includes(factKey);

    let state: FactVerificationState;
    if (openFlags.length) state = "needs_review";
    else if (conflicting) state = "conflicting";
    else if (strictBasis && verifiedEv) state = "verified";
    else if (reviewedEv) state = "reviewed_unverified";
    else if (obsLatest.size) state = "observed_only";
    else state = "unknown";

    const lastChecked = refs.map((r) => r.lastChecked).filter((x): x is string => !!x).sort().pop() ?? null;
    const worst = refs.reduce<HealthState | "unknown">((w, r) => (SEVERITY[r.health] > SEVERITY[w] ? r.health : w), refs.length ? "healthy" : "unknown");
    const stale = refs.length > 0 && refs.every((r) => r.health === "unavailable" || r.health === "expired");

    const explanation: string[] = [];
    if (canonical === null && !refs.length) explanation.push("Providia has no recorded value or source for this fact. It is unknown.");
    if (canonical !== null && !latestPerSource.size) explanation.push("Providia states this value but no reviewed evidence is recorded for it.");
    for (const r of refs) {
      const when = r.statedAt ? ` on ${r.statedAt.slice(0, 10)}` : "";
      explanation.push(r.role === "evidence" ? `Reviewed evidence from ${r.url || `source ${r.sourceId}`} (tier ${r.tier})${when}.` : `Read from ${r.url || `source ${r.sourceId}`}${when}; observed, not reviewed.`);
      if (r.agreesWithCanonical === false) explanation.push(`That source states a different value than Providia (${JSON.stringify(r.statedValue)}).`);
      if (r.health === "unavailable") explanation.push(`${r.url || `Source ${r.sourceId}`} is currently unavailable; the last good copy is kept as evidence and is not refreshed.`);
      else if (r.health === "degraded") explanation.push(`${r.url || `Source ${r.sourceId}`} failed its latest check and is being retried.`);
      else if (r.health === "redirected") explanation.push(`${r.url || `Source ${r.sourceId}`} now redirects elsewhere.`);
      else if (r.health === "replaced") explanation.push(`${r.url || `Source ${r.sourceId}`} has moved permanently; a replacement source needs editorial review.`);
    }
    if (lastChange) explanation.push(`Changed on ${lastChange.detectedAt.slice(0, 10)} (${lastChange.changeType}, ${lastChange.materiality}).`);
    for (const f of openFlags) explanation.push(`Under review since ${f.raisedAt.slice(0, 10)}: ${f.reason}.`);
    if (state === "verified") explanation.push("Strictly verified by an editor against an official source.");
    if (state === "observed_only") explanation.push("Not verified: this value was read automatically and has not been reviewed.");

    return {
      factKey,
      value: canonical,
      state,
      sources: refs,
      lastChecked,
      changed: { changed: !!lastChange, lastChangeAt: lastChange?.detectedAt ?? null, lastChangeType: lastChange?.changeType ?? null, oldValue: lastChange?.oldValue ?? null, newValue: lastChange?.newValue ?? null },
      sourceHealth: worst,
      stale,
      openFlags,
      explanation,
    };
  });

  return { cycleId: input.cycleId, editorialState: input.editorial.editorialState, strictVerified: input.editorial.strictVerified, facts };
}

export { isCitable };
