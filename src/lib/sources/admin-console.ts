import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Read model for /admin/sources (M12): what editors need to run the source network. Service role, server only, behind the
 * admin check in the route. Read-only: every write goes through admin-actions.ts. A failed read throws, so the route answers
 * 503 and the console never shows partial numbers as if they were whole.
 */

type Row = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const s = (v: unknown) => (typeof v === "string" ? v : null);

export interface ConsoleOverview {
  sourcesTotal: number;
  byStatus: { active: number; unavailable: number; redirected: number; retired: number };
  byHealth: { healthy: number; degraded: number; unavailable: number; restored: number; redirected: number; replaced: number; expired: number; noHealthRow: number };
  neverChecked: number;
  oldestCheckAt: string | null;
  dueForRecheck: number;
  openFlags: number;
  correctionsWaiting: number;
  correctionsAcceptedUnapplied: number;
  staleVerifiedCycles: number;
  generatedAt: string;
}

export interface AdminConsole {
  overview: ConsoleOverview;
  unhealthySources: Array<{ sourceId: number; url: string | null; cycleId: string | null; state: string; consecutiveFailures: number; lastSuccessAt: string | null; lastFailureAt: string | null; lastHttpStatus: number | null; stateChangedAt: string }>;
  staleVerification: Array<{ cycleId: string; title: string; newestCheckAt: string | null; daysSinceCheck: number | null }>;
  recentChanges: Array<{ entryId: string; entryType: string; cycleId: string | null; factKey: string | null; detailType: string | null; materiality: string | null; occurredAt: string }>;
  flags: Array<{ id: number; cycleId: string; factKey: string; reason: string; raisedAt: string }>;
  corrections: Array<{
    id: number;
    providerId: string;
    cycleId: string | null;
    factKey: string;
    claimed: unknown;
    evidenceUrl: string | null;
    note: string | null;
    state: string;
    createdAt: string;
    decidedBy: string | null;
    decisionNote: string | null;
    applied: boolean;
    /** Official sources of the listing: the only valid evidence for applying the correction. */
    evidenceSources: Array<{ id: number; url: string; tier: number }>;
  }>;
  domains: Array<{ id: number; providerId: string; domain: string; kind: string; state: string; verifiedBy: string | null }>;
  unownedSources: Array<{ sourceId: number; url: string; tier: number; cycleId: string | null; providerId: string | null }>;
  audit: Array<{ id: number; subjectType: string; subjectId: string; action: string; actorRef: string; createdAt: string }>;
}

const must = <T,>(label: string, r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return (r.data ?? ([] as unknown as T)) as T;
};

export async function loadAdminConsole(db: SupabaseClient): Promise<AdminConsole> {
  const [ov, health, stale, changes, flags, corrections, domains, audit, officialSources] = await Promise.all([
    db.from("provenance_source_overview").select("*").maybeSingle(),
    db.from("source_health").select("source_id, health_state, consecutive_failures, last_success_at, last_failure_at, last_http_status, state_changed_at").in("health_state", ["unavailable", "degraded", "redirected", "replaced"]).order("state_changed_at", { ascending: false }).limit(25),
    db.from("provenance_stale_verification").select("cycle_id, title, newest_check_at, days_since_check").order("days_since_check", { ascending: false, nullsFirst: true }).limit(25),
    db.from("source_change_log").select("entry_id, entry_type, cycle_id, fact_key, detail_type, materiality, occurred_at").order("occurred_at", { ascending: false }).limit(30),
    db.from("source_fact_flags").select("id, cycle_id, fact_key, reason, raised_at").eq("flag_state", "open").order("raised_at", { ascending: true }).limit(50),
    db.from("source_corrections").select("id, provider_id, cycle_id, fact_key, claimed_value, evidence_url, note, state, created_at, decided_by, decision_note").in("state", ["submitted", "under_review", "accepted"]).order("created_at", { ascending: false }).limit(50),
    db.from("provider_domains").select("id, provider_id, domain, kind, verification_state, verified_by").eq("verification_state", "unverified").order("created_at", { ascending: true }).limit(50),
    db.from("source_audit_log").select("id, subject_type, subject_id, action, actor_ref, created_at").order("id", { ascending: false }).limit(30),
    db.from("opportunity_sources").select("id, url, tier, cycle_id, provider_id").eq("is_official", true).eq("status", "active").order("id", { ascending: true }).limit(200),
  ]);

  const o = (must("overview", ov as never) as Row | never[]) as Row;
  if (!o || Array.isArray(o) || o.sources_total === undefined) throw new Error("overview: no row");
  const overview: ConsoleOverview = {
    sourcesTotal: n(o.sources_total),
    byStatus: { active: n(o.sources_active), unavailable: n(o.sources_unavailable), redirected: n(o.sources_redirected), retired: n(o.sources_retired) },
    byHealth: { healthy: n(o.health_healthy), degraded: n(o.health_degraded), unavailable: n(o.health_unavailable), restored: n(o.health_restored), redirected: n(o.health_redirected), replaced: n(o.health_replaced), expired: n(o.health_expired), noHealthRow: n(o.active_without_health) },
    neverChecked: n(o.never_checked),
    oldestCheckAt: s(o.oldest_check_at),
    dueForRecheck: n(o.due_for_recheck),
    openFlags: n(o.open_flags),
    correctionsWaiting: n(o.corrections_waiting),
    correctionsAcceptedUnapplied: n(o.corrections_accepted_unapplied),
    staleVerifiedCycles: n(o.stale_verified_cycles),
    generatedAt: String(o.generated_at),
  };

  // Unhealthy sources: add the URL and listing from the source row.
  const healthRows = must("health", health as never) as Row[];
  const hIds = healthRows.map((h) => n(h.source_id));
  const hSources = hIds.length ? (must("health sources", (await db.from("opportunity_sources").select("id, url, cycle_id").in("id", hIds)) as never) as Row[]) : [];
  const hSrc = new Map(hSources.map((r) => [n(r.id), r]));
  const unhealthySources = healthRows.map((h) => ({
    sourceId: n(h.source_id),
    url: s(hSrc.get(n(h.source_id))?.url),
    cycleId: s(hSrc.get(n(h.source_id))?.cycle_id),
    state: String(h.health_state),
    consecutiveFailures: n(h.consecutive_failures),
    lastSuccessAt: s(h.last_success_at),
    lastFailureAt: s(h.last_failure_at),
    lastHttpStatus: h.last_http_status == null ? null : n(h.last_http_status),
    stateChangedAt: String(h.state_changed_at),
  }));

  // Corrections: applied marker and the official sources of each correction's listing.
  const corrRows = must("corrections", corrections as never) as Row[];
  const corrIds = corrRows.map((c) => String(c.id));
  const appliedRows = corrIds.length ? (must("applied", (await db.from("source_audit_log").select("subject_id").eq("subject_type", "correction").eq("action", "applied").in("subject_id", corrIds)) as never) as Row[]) : [];
  const applied = new Set(appliedRows.map((r) => String(r.subject_id)));
  const acceptedCycles = [...new Set(corrRows.filter((c) => c.state === "accepted" && c.cycle_id).map((c) => String(c.cycle_id)))];
  const evSources = acceptedCycles.length ? (must("evidence sources", (await db.from("opportunity_sources").select("id, url, tier, cycle_id").in("cycle_id", acceptedCycles).eq("is_official", true).lte("tier", 2)) as never) as Row[]) : [];

  // Sources without an ownership record (candidates for "set ownership"). The provider is the one that owns the listing's programme.
  const official = must("official sources", officialSources as never) as Row[];
  const owned = official.length ? (must("ownership", (await db.from("source_ownership").select("source_id").in("source_id", official.map((r) => n(r.id)))) as never) as Row[]) : [];
  const ownedIds = new Set(owned.map((r) => n(r.source_id)));
  const candidates = official.filter((r) => !ownedIds.has(n(r.id))).slice(0, 25);
  const cycleIds = [...new Set(candidates.map((r) => s(r.cycle_id)).filter((x): x is string => !!x))];
  const cycles = cycleIds.length ? (must("cycles", (await db.from("opportunity_cycles").select("id, programme_id").in("id", cycleIds)) as never) as Row[]) : [];
  const progIds = [...new Set(cycles.map((c) => String(c.programme_id)))];
  const progs = progIds.length ? (must("programmes", (await db.from("opportunity_programmes").select("id, provider_id").in("id", progIds)) as never) as Row[]) : [];
  const providerOfProg = new Map(progs.map((p) => [String(p.id), String(p.provider_id)]));
  const providerOfCycle = new Map(cycles.map((c) => [String(c.id), providerOfProg.get(String(c.programme_id)) ?? null]));

  return {
    overview,
    unhealthySources,
    staleVerification: (must("stale", stale as never) as Row[]).map((r) => ({ cycleId: String(r.cycle_id), title: String(r.title), newestCheckAt: s(r.newest_check_at), daysSinceCheck: r.days_since_check == null ? null : n(r.days_since_check) })),
    recentChanges: (must("changes", changes as never) as Row[]).map((r) => ({ entryId: String(r.entry_id), entryType: String(r.entry_type), cycleId: s(r.cycle_id), factKey: s(r.fact_key), detailType: s(r.detail_type), materiality: s(r.materiality), occurredAt: String(r.occurred_at) })),
    flags: (must("flags", flags as never) as Row[]).map((r) => ({ id: n(r.id), cycleId: String(r.cycle_id), factKey: String(r.fact_key), reason: String(r.reason), raisedAt: String(r.raised_at) })),
    corrections: corrRows.map((c) => ({
      id: n(c.id),
      providerId: String(c.provider_id),
      cycleId: s(c.cycle_id),
      factKey: String(c.fact_key),
      claimed: c.claimed_value,
      evidenceUrl: s(c.evidence_url),
      note: s(c.note),
      state: String(c.state),
      createdAt: String(c.created_at),
      decidedBy: s(c.decided_by),
      decisionNote: s(c.decision_note),
      applied: applied.has(String(c.id)),
      evidenceSources: evSources.filter((r) => s(r.cycle_id) === s(c.cycle_id)).map((r) => ({ id: n(r.id), url: String(r.url), tier: n(r.tier) })),
    })),
    domains: (must("domains", domains as never) as Row[]).map((r) => ({ id: n(r.id), providerId: String(r.provider_id), domain: String(r.domain), kind: String(r.kind), state: String(r.verification_state), verifiedBy: s(r.verified_by) })),
    unownedSources: candidates.map((r) => ({ sourceId: n(r.id), url: String(r.url), tier: n(r.tier), cycleId: s(r.cycle_id), providerId: s(r.cycle_id) ? (providerOfCycle.get(String(r.cycle_id)) ?? s(r.provider_id)) : s(r.provider_id) })),
    audit: (must("audit", audit as never) as Row[]).map((r) => ({ id: n(r.id), subjectType: String(r.subject_type), subjectId: String(r.subject_id), action: String(r.action), actorRef: String(r.actor_ref), createdAt: String(r.created_at) })),
  };
}
