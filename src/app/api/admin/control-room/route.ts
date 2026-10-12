import { adminOnly, daysAgo, noStore } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const READ_MODEL_SAFETY_CAP = 20_000;

type EditorialRow = {
  cycle_id: string;
  editorial_state: string;
  strict_verified: boolean;
  evidence_density: number | null;
  reverify_reason: string | null;
  updated_at: string;
};

type SourceRow = {
  id: number;
  status: string;
  tier: number;
  cycle_id: string | null;
  programme_id: string | null;
  provider_id: string | null;
  last_checked_at: string | null;
  last_available_at: string | null;
};

type ChangeRow = {
  id: number;
  cycle_id: string;
  fact_key: string;
  materiality: string;
  detected_at: string;
};

type ReviewRow = { change_event_id: number; review_state: string };
type DbError = { message?: string } | null;

const countBy = <T>(rows: T[], key: (row: T) => string) =>
  rows.reduce<Record<string, number>>((out, row) => {
    const k = key(row);
    out[k] = (out[k] ?? 0) + 1;
    return out;
  }, {});

const ageHours = (iso: string | null | undefined) => {
  if (!iso) return null;
  const ms = Date.now() - Date.parse(iso);
  return Number.isFinite(ms) ? Math.max(0, Math.round((ms / 3_600_000) * 10) / 10) : null;
};

const assertNoError = (label: string, error: DbError) => {
  if (error) throw new Error(`${label}: ${error.message ?? "database read failed"}`);
};

/**
 * M4 Control Room read model.
 *
 * This endpoint intentionally performs only privileged reads. M3 editorial/provenance state remains
 * function-owned in Postgres; the dashboard cannot mutate verification, evidence, change history or sources.
 * Operational reads fail closed: partial database failures or silently truncated read models return 503.
 */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const db = g.db;

  const exactCount = async (table: string, filter?: [string, "eq" | "gt", string]) => {
    const q = db.from(table).select("*", { count: "exact", head: true });
    const result = await (filter ? q[filter[1]](filter[0], filter[2]) : q);
    assertNoError(`count ${table}`, result.error);
    if (result.count === null) throw new Error(`count ${table}: exact count unavailable`);
    return result.count;
  };

  const loadEditorial = async () => {
    const rows: EditorialRow[] = [];
    for (let from = 0; from < READ_MODEL_SAFETY_CAP; from += PAGE_SIZE) {
      const result = await db
        .from("opportunity_cycle_editorial_state")
        .select("cycle_id, editorial_state, strict_verified, evidence_density, reverify_reason, updated_at")
        .order("cycle_id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      assertNoError("load editorial state", result.error);
      const page = (result.data ?? []) as EditorialRow[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
    throw new Error(`editorial state exceeded ${READ_MODEL_SAFETY_CAP} rows; aggregate read model required`);
  };

  const loadSources = async () => {
    const rows: SourceRow[] = [];
    for (let from = 0; from < READ_MODEL_SAFETY_CAP; from += PAGE_SIZE) {
      const result = await db
        .from("opportunity_sources")
        .select("id, status, tier, cycle_id, programme_id, provider_id, last_checked_at, last_available_at")
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      assertNoError("load provenance sources", result.error);
      const page = (result.data ?? []) as SourceRow[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
    throw new Error(`provenance sources exceeded ${READ_MODEL_SAFETY_CAP} rows; aggregate read model required`);
  };

  const loadChanges = async () => {
    const rows: ChangeRow[] = [];
    for (let from = 0; from < READ_MODEL_SAFETY_CAP; from += PAGE_SIZE) {
      const result = await db
        .from("opportunity_change_events")
        .select("id, cycle_id, fact_key, materiality, detected_at")
        .order("detected_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      assertNoError("load change history", result.error);
      const page = (result.data ?? []) as ChangeRow[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
    throw new Error(`change history exceeded ${READ_MODEL_SAFETY_CAP} rows; aggregate read model required`);
  };

  const loadReviews = async () => {
    const rows: ReviewRow[] = [];
    for (let from = 0; from < READ_MODEL_SAFETY_CAP; from += PAGE_SIZE) {
      const result = await db
        .from("opportunity_change_reviews")
        .select("change_event_id, review_state")
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      assertNoError("load change review history", result.error);
      const page = (result.data ?? []) as ReviewRow[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
    throw new Error(`change review history exceeded ${READ_MODEL_SAFETY_CAP} rows; aggregate read model required`);
  };

  try {
    const [
      providers,
      programmes,
      cycles,
      snapshots,
      evidence,
      errors24,
      errors7,
      editorial,
      sources,
      changes,
      reviews,
      collectorResult,
    ] = await Promise.all([
      exactCount("opportunity_providers"),
      exactCount("opportunity_programmes"),
      exactCount("opportunity_cycles"),
      exactCount("opportunity_source_snapshots"),
      exactCount("opportunity_fact_evidence"),
      exactCount("error_events", ["at", "gt", daysAgo(1)]),
      exactCount("error_events", ["at", "gt", daysAgo(7)]),
      loadEditorial(),
      loadSources(),
      loadChanges(),
      loadReviews(),
      db.from("collector_state").select("changed_at, deployed_at").eq("id", 1).maybeSingle(),
    ]);

    assertNoError("load collector state", collectorResult.error);
    const collector = collectorResult.data as { changed_at?: string | null; deployed_at?: string | null } | null;

    if (editorial.length !== cycles) {
      throw new Error(`editorial projection mismatch: ${editorial.length} rows for ${cycles} cycles`);
    }

    const resolvedChangeIds = new Set(reviews.filter((r) => r.review_state === "resolved").map((r) => r.change_event_id));
    const pendingMaterial = changes.filter(
      (c) => (c.materiality === "material" || c.materiality === "critical") && !resolvedChangeIds.has(c.id),
    );
    const pendingCritical = pendingMaterial.filter((c) => c.materiality === "critical");
    const reverifyRequired = editorial.filter((r) => r.editorial_state === "reverify_required");
    const sourceUnavailable = editorial.filter((r) => r.editorial_state === "source_unavailable");
    const strictVerified = editorial.filter((r) => r.strict_verified);
    const cyclesWithEvidence = editorial.filter((r) => (r.evidence_density ?? 0) > 0).length;
    const activeSources = sources.filter((s) => s.status === "active").length;
    const unavailableSources = sources.filter((s) => s.status !== "active").length;

    const collectorChangedAgeHours = ageHours(collector?.changed_at);
    const collectorDeployedAgeHours = ageHours(collector?.deployed_at);

    const checks = [
      {
        key: "material-change-queue",
        label: "Material change queue",
        status: pendingCritical.length > 0 ? "critical" : pendingMaterial.length > 0 ? "attention" : "healthy",
        value: pendingMaterial.length,
        detail:
          pendingCritical.length > 0
            ? `${pendingCritical.length} unresolved critical change${pendingCritical.length === 1 ? "" : "s"}.`
            : pendingMaterial.length > 0
              ? "Material changes still require resolution."
              : "No unresolved material or critical changes.",
      },
      {
        key: "reverification",
        label: "Re-verification queue",
        status: reverifyRequired.length > 0 ? "attention" : "healthy",
        value: reverifyRequired.length,
        detail: reverifyRequired.length > 0 ? "Cycles are waiting for strict re-verification." : "No cycles currently require re-verification.",
      },
      {
        key: "source-health",
        label: "Source health",
        status: sources.length === 0 || unavailableSources > 0 ? "attention" : "healthy",
        value: unavailableSources,
        detail:
          sources.length === 0
            ? "No M3 provenance sources have been registered yet."
            : unavailableSources > 0
              ? "One or more registered sources are not active."
              : "All registered sources are active.",
      },
      {
        key: "runtime-errors",
        label: "Runtime errors (24 h)",
        status: errors24 > 0 ? "attention" : "healthy",
        value: errors24,
        detail: errors24 > 0 ? "Review recent application error events." : "No application errors recorded in the last 24 hours.",
      },
      {
        key: "collector-freshness",
        label: "Collector state freshness",
        status: collectorChangedAgeHours === null || collectorChangedAgeHours > 24 ? "attention" : "healthy",
        value: collectorChangedAgeHours,
        unit: "h",
        detail: collectorChangedAgeHours === null ? "Collector has not reported a state-change timestamp." : "Hours since collector state last changed; this is not a run-success signal.",
      },
    ] as const;

    return Response.json(
      {
        generatedAt: new Date().toISOString(),
        domain: { providers, programmes, cycles },
        editorial: {
          total: editorial.length,
          strictVerified: strictVerified.length,
          states: countBy(editorial, (r) => r.editorial_state),
          reverifyRequired: reverifyRequired.length,
          sourceUnavailable: sourceUnavailable.length,
          cyclesWithEvidence,
          provenanceCoverage: cycles ? Math.round((cyclesWithEvidence / cycles) * 1000) / 10 : 0,
        },
        provenance: {
          sources: sources.length,
          activeSources,
          unavailableSources,
          snapshots,
          evidence,
          tiers: countBy(sources, (s) => `tier_${s.tier}`),
        },
        change: {
          events: changes.length,
          pendingMaterial: pendingMaterial.length,
          pendingCritical: pendingCritical.length,
          reviews: reviews.length,
          recent: pendingMaterial.slice(0, 12),
        },
        reliability: { errors24, errors7 },
        collector: {
          changedAt: collector?.changed_at ?? null,
          deployedAt: collector?.deployed_at ?? null,
          changedAgeHours: collectorChangedAgeHours,
          deployedAgeHours: collectorDeployedAgeHours,
        },
        checks,
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("M4 control room read failed", error);
    return Response.json({ reason: "control_room_unavailable" }, { status: 503, headers: noStore });
  }
}
