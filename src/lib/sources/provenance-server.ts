import type { SupabaseClient } from "@supabase/supabase-js";
import { explainProvenance, type CycleProvenance, type ProvChange, type ProvEvidence, type ProvFlag, type ProvObserved, type ProvSource } from "../../domain/sources/provenance";
import type { HealthState } from "../../domain/sources/types";
import { adminDb } from "../collector/db";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

/**
 * Loads every row the explainer needs for one cycle (service role, server only) and returns plain data a UI can render:
 * per fact, what Providia states, where it came from, when it was last checked, whether it changed, whether it is
 * verified, and whether its sources are healthy. Read-only. Returns null when the cycle does not exist.
 */
export async function loadCycleProvenance(cycleId: string, db: SupabaseClient = adminDb()): Promise<CycleProvenance | null> {
  const { data: cycle } = await db.from("opportunity_cycles").select("id, status, opens_on, deadline, application_url, official_url, funding, eligibility, requirements, host_country, levels, fields, destinations").eq("id", cycleId).maybeSingle();
  if (!cycle) return null;
  const c = cycle as Row;

  const [{ data: ownSources }, { data: evidenceRows }, { data: changeRows }, { data: flagRows }, { data: stateRow }] = await Promise.all([
    db.from("opportunity_sources").select("id, url, source_type, tier, is_official, status, last_checked_at, last_available_at").eq("cycle_id", cycleId),
    db.from("opportunity_fact_evidence").select("id, fact_key, fact_value, source_id, snapshot_id, evidence_status, review_state, verified_at, created_at, correction_of_id").eq("cycle_id", cycleId).order("created_at", { ascending: false }).limit(500),
    db.from("opportunity_change_events").select("id, fact_key, source_id, change_type, materiality, detected_at, old_value, new_value").eq("cycle_id", cycleId).order("detected_at", { ascending: false }).limit(200),
    db.from("source_fact_flags").select("id, fact_key, flag_state, reason, raised_at, change_event_id").eq("cycle_id", cycleId).limit(200),
    db.from("opportunity_cycle_editorial_state").select("editorial_state, strict_verified, verified_fact_keys").eq("cycle_id", cycleId).maybeSingle(),
  ]);

  const ev = (evidenceRows ?? []) as Row[];
  const sourceRows = new Map<number, Row>();
  for (const s of (ownSources ?? []) as Row[]) sourceRows.set(num(s.id), s);
  const missing = [...new Set(ev.map((e) => num(e.source_id)))].filter((id) => !sourceRows.has(id));
  if (missing.length) {
    const { data } = await db.from("opportunity_sources").select("id, url, source_type, tier, is_official, status, last_checked_at, last_available_at").in("id", missing);
    for (const s of (data ?? []) as Row[]) sourceRows.set(num(s.id), s);
  }
  const ids = [...sourceRows.keys()];
  const { data: healthRows } = ids.length ? await db.from("source_health").select("source_id, health_state, consecutive_failures, stale_since, last_known_good_snapshot_id, last_known_good_at, last_success_at").in("source_id", ids) : { data: [] as Row[] };
  const health = new Map<number, Row>(((healthRows ?? []) as Row[]).map((h) => [num(h.source_id), h]));

  const lkg = [...health.values()].map((h) => h.last_known_good_snapshot_id).filter((x): x is number => typeof x === "number");
  const { data: factRows } = lkg.length ? await db.from("source_snapshot_facts").select("snapshot_id, source_id, fact_key, fact_value, snippet").in("snapshot_id", lkg) : { data: [] as Row[] };

  const sources: ProvSource[] = ids.map((id) => {
    const s = sourceRows.get(id)!;
    const h = health.get(id);
    return {
      id,
      url: String(s.url),
      sourceType: String(s.source_type),
      tier: num(s.tier),
      isOfficial: s.is_official === true,
      status: String(s.status),
      lastCheckedAt: str(s.last_checked_at),
      lastAvailableAt: str(s.last_available_at),
      health: h ? { state: h.health_state as HealthState, consecutiveFailures: num(h.consecutive_failures), staleSince: str(h.stale_since), lastKnownGoodAt: str(h.last_known_good_at), lastSuccessAt: str(h.last_success_at) } : null,
    };
  });

  const superseded = new Map<number, number>();
  for (const e of ev) if (e.correction_of_id != null) superseded.set(num(e.correction_of_id), num(e.id));
  const evidence: ProvEvidence[] = ev.map((e) => ({ id: num(e.id), factKey: String(e.fact_key), value: e.fact_value, sourceId: num(e.source_id), snapshotId: e.snapshot_id == null ? null : num(e.snapshot_id), evidenceStatus: String(e.evidence_status), reviewState: String(e.review_state), verifiedAt: str(e.verified_at), createdAt: String(e.created_at), supersededBy: superseded.get(num(e.id)) ?? null }));

  const observed: ProvObserved[] = ((factRows ?? []) as Row[]).map((f) => {
    const h = health.get(num(f.source_id));
    return { snapshotId: num(f.snapshot_id), sourceId: num(f.source_id), factKey: String(f.fact_key), value: String(f.fact_value), snippet: str(f.snippet), fetchedAt: str(h?.last_known_good_at) ?? new Date(0).toISOString() };
  });
  const changes: ProvChange[] = ((changeRows ?? []) as Row[]).map((r) => ({ id: num(r.id), factKey: String(r.fact_key), sourceId: r.source_id == null ? null : num(r.source_id), changeType: String(r.change_type), materiality: String(r.materiality), detectedAt: String(r.detected_at), oldValue: r.old_value, newValue: r.new_value }));
  const flags: ProvFlag[] = ((flagRows ?? []) as Row[]).map((r) => ({ id: num(r.id), factKey: String(r.fact_key), state: r.flag_state === "cleared" ? "cleared" : "open", reason: String(r.reason), raisedAt: String(r.raised_at), changeEventId: r.change_event_id == null ? null : num(r.change_event_id) }));

  const canonical: Record<string, unknown> = {};
  canonical.status = c.status === "live" ? "open" : "closed";
  for (const k of ["opens_on", "deadline", "application_url", "official_url", "host_country"] as const) if (c[k] != null) canonical[k] = c[k];
  for (const k of ["funding", "eligibility", "requirements"] as const) {
    const v = c[k];
    if (v != null && !(typeof v === "object" && Object.keys(v as object).length === 0)) canonical[k] = v;
  }
  for (const k of ["levels", "fields", "destinations"] as const) if (Array.isArray(c[k]) && (c[k] as unknown[]).length) canonical[k] = c[k];

  const st = (stateRow ?? {}) as Row;
  return explainProvenance({
    cycleId,
    canonical,
    sources,
    evidence,
    observed,
    changes,
    flags,
    editorial: { editorialState: str(st.editorial_state) ?? "discovered", strictVerified: st.strict_verified === true, verifiedFactKeys: Array.isArray(st.verified_fact_keys) ? (st.verified_fact_keys as string[]) : [] },
  });
}
