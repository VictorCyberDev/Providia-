import type { SqlSection } from "../../src/lib/control-room/model";

/** Fixtures shaped exactly like the JSON the public.control_room_* functions return (see tests/sql/controlroom-sections.sql). */
export const AS_OF = "2026-10-01T12:00:00+00:00";

export const ok = (value: unknown) => ({ state: "ok" as const, value });
export const notConnected = (...missing: string[]) => ({ state: "not_connected" as const, missing });
export const unavailable = (reason: string) => ({ state: "unavailable" as const, reason });
export const section = (metrics: Record<string, unknown>, asOf = AS_OF): SqlSection => ({ as_of: asOf, metrics });

/** SQL-shaped output of control_room_floor_rows. */
export const floored = (rows: Array<{ label: string; n: number; [k: string]: unknown }>, hidden = 0) => ({
  k: 5,
  rows,
  hidden_buckets: hidden,
  total: hidden ? null : rows.reduce((s, r) => s + r.n, 0),
});
export const scalar = (n: number | null, suppressed = false) => ({ n, suppressed });

export const opportunityRaw = (): SqlSection =>
  section({
    queue: ok({ depth: 3, errors: 1, oldest_queued_first_seen: "2026-09-26T12:00:00+00:00", oldest_queued_age_hours: 120 }),
    last_runs: ok({ discover_last_new_post_at: "2026-10-01T11:00:00+00:00", process_last_processed_at: "2026-09-30T16:00:00+00:00", recheck_last_snapshot_at: null, collector_state_changed_at: null, collector_deployed_at: null }),
    funnel: ok([
      { days: 1, added: 1, rejected: 0, duplicate: 0, error: 1 },
      { days: 7, added: 2, rejected: 2, duplicate: 0, error: 1 },
      { days: 30, added: 2, rejected: 2, duplicate: 1, error: 1 },
    ]),
    reasons_7d: ok([{ status: "rejected", reason: "official page unreadable", n: 2 }]),
    reasons_30d: ok([{ status: "rejected", reason: "official page unreadable", n: 2 }, { status: "duplicate", reason: "same title", n: 1 }]),
    cycles: ok({ by_status: { live: 3, expired: 1 }, live_total: 3, live_open: 2, live_past_deadline: 1, live_without_deadline: 1 }),
    listings: ok({ live: 3, expired: 1 }),
    recheck_coverage: ok({ live_cycles: 2, checked_7d: 1, checked_30d: 2, share_7d_pct: 50, share_30d_pct: 100 }),
    deadline_not_found: ok({ cycles_observed_30d: 2, deadline_not_found: 1, unreadable: 0 }),
    failed_sources: ok({ sources_unavailable: 1, health_states: { unavailable: 1 }, worst: [{ cycle_id: "cycle:cr-1", host: "example.org", health_state: "unavailable", consecutive_failures: 3, last_failure_at: "2026-09-30T12:00:00+00:00", last_http_status: 503 }] }),
  });

export const verificationRaw = (): SqlSection =>
  section({
    sources: ok({ total: 2, unavailable: 1, by_status: { active: 1, unavailable: 1 }, by_tier: { tier_1: 2 } }),
    snapshots: ok({ total: 2, last_30d: 2, unreadable_30d: 0, latest_fetched_at: "2026-09-28T12:00:00+00:00" }),
    evidence: ok({ total: 0, cycles_with_evidence: 0, by_evidence_status: {}, by_review_state: {} }),
    cycles_verification: ok({ cycles: 4, strict_verified: 0, stale_verified_90d: 0, reverify_required: 0, source_unavailable: 0, by_state: { discovered: 4 } }),
    open_flags: ok({ open: 1, oldest_raised_at: "2026-09-30T12:00:00+00:00", cycles_affected: 1, by_fact: { deadline: 1 } }),
    material_changes_30d: ok({ material: 1, critical: 0, cycles_affected: 1, by_type: { deadline: 1 } }),
  });

export const billingRaw = (recurring: unknown = notConnected("public.billing_subscriptions", "public.billing_plans")): SqlSection =>
  section({
    plan_states: ok(floored([{ label: "free", n: 6 }], 1)),
    payments_by_status: ok({ days_30: floored([{ label: "success", n: 5 }], 1), days_7: floored([]), latest_paid_at: "2026-09-29T12:00:00+00:00" }),
    recurring,
    webhooks: ok({ recorded_total: 0, last_received_at: null, outcomes_7d: {} }),
  });

export const learningRaw = (): SqlSection =>
  section({
    registered_versions: ok({ course_versions: 2, courses: 2, latest_registered_at: "2026-09-20T12:00:00+00:00" }),
    enrollments_by_course: ok(floored([{ label: "course-a", n: 6 }], 1)),
    enrollment_totals: ok({ learners: scalar(6), enrollments_total: scalar(null, true), enrollments_30d: scalar(0) }),
    lesson_completions: ok({ passed_total: scalar(12), passed_30d: scalar(null, true) }),
    assessments: ok({ windows: [{ days: 30, submitted: scalar(5), passed: scalar(4), pass_rate_pct: 80 }, { days: 90, submitted: scalar(null, true), passed: scalar(null, true), pass_rate_pct: null }], in_progress: scalar(0) }),
    completions_certificates: ok({ completions_total: scalar(0), completions_30d: scalar(0), certificates_valid: scalar(0), certificates_issued_30d: scalar(0), certificates_revoked: scalar(0) }),
    abandonment: ok({ open_enrollments: scalar(8), inactive_14d: scalar(null, true) }),
  });

export const careerRaw = (): SqlSection =>
  section({
    goals_by_role: ok(floored([{ label: "role-a", n: 6 }], 1)),
    snapshots: ok({ snapshots_total: scalar(7), snapshots_30d: scalar(7), latest_computed_at: "2026-09-30T12:00:00+00:00" }),
    readiness_labels: ok(floored([{ label: "Building", n: 7 }])),
    common_gaps: ok(floored([{ label: "ai.prompting", n: 7 }])),
    no_course: ok({ goals: scalar(7), by_skill: floored([{ label: "ai.prompting", n: 7 }]) }),
    interview_practice: ok({ sessions_30d: scalar(0), sessions_total: scalar(0), by_kind_30d: floored([]), completed_30d: scalar(0) }),
  });

export const masteryRaw = (): SqlSection =>
  section({
    submissions_by_status: ok(floored([{ label: "accepted", n: 9 }, { label: "pending_review", n: 5 }], 1)),
    review_queue: ok({ depth: scalar(5), oldest_age_hours: 30.5, older_than_2d: scalar(0), older_than_7d: scalar(0) }),
    acceptance_by_authority: ok([{ label: "rubric", decided: 12, accepted: 9, acceptance_rate_pct: 75 }]),
    acceptance_hidden: ok({ authorities_below_floor: 1 }),
    simulation_runs: ok({ started_total: scalar(6), submitted_total: scalar(5), started_30d: scalar(6) }),
    assessment_attempts: ok({ attempts_30d: scalar(null, true), pass_rate_30d_pct: null }),
  });

export const growthRaw = (): SqlSection =>
  section({
    runs: ok({ last: { kind: "daily", status: "completed", started_at: "2026-10-01T03:40:00+00:00", completed_at: "2026-10-01T03:41:00+00:00", steps_done: 4 }, by_status_30d: { completed: 29, failed: 1 } }),
    signals: ok({ ingested_7d: 40, ingested_30d: 120, latest_at: "2026-10-01T03:40:00+00:00", by_kind_30d: { search: 100, referral: 20 } }),
    demand_top: ok({ active: 3, top: [{ intent: "Chevening deadline", audience: "students", geography: "NG", lifecycle_stage: "evaluate", related_entity_type: "programme", priority_score: 0.82, score_breakdown: { demand: 0.5, freshness: 0.3 }, scored_at: "2026-10-01T03:55:00+00:00", last_observed_at: "2026-10-01T03:40:00+00:00" }] }),
    decisions_recent: ok({ total_30d: 4, recent: [{ kind: "create_content", subject_type: "demand_object", summary: "Write the Chevening guide", outcome: "", no_evidence_reason: "", decided_at: "2026-10-01T04:00:00+00:00" }] }),
    newsroom: ok({ editions_30d: 20, no_news_30d: 2, last_edition_date: "2026-10-01", last_compiled_at: "2026-10-01T05:25:00+00:00", compile_runs_by_status_30d: { completed: 20 } }),
    distribution: ok({ by_state: { sent: 10, dead_letter: 2, queued: 1 }, dead_letter: 2, indeterminate: 0, oldest_pending_created_at: "2026-09-30T12:00:00+00:00", oldest_dead_letter_at: "2026-09-25T12:00:00+00:00" }),
    referral_funnel: ok({ attributions_by_status: floored([{ label: "activated", n: 5 }, { label: "pending", n: 9 }], 1), events_30d_by_kind: floored([{ label: "signup", n: 14 }]) }),
    ambassadors: ok(floored([{ label: "active", n: 5 }])),
    partners: ok({ by_status: { active: 2, prospect: 3 }, outreach_by_status: { sent: 1 } }),
    widgets: ok({ loads_7d: 30, loads_30d: 100, latest_day: "2026-09-30", by_widget_30d: { deadlines: 100 } }),
    experiments: ok({
      by_status: { running: 3, completed: 1 },
      running: [
        { exp_key: "exp-a", surface: "home", started_at: "2026-09-20T12:00:00+00:00", guardrails_defined: 2, latest_analysis: { taken_at: "2026-09-30T12:00:00+00:00", recommendation: "extend", blocking: true, is_interim: true, reason_codes: ["srm"] } },
        { exp_key: "exp-b", surface: "pricing", started_at: "2026-09-21T12:00:00+00:00", guardrails_defined: 1, latest_analysis: null },
        { exp_key: "exp-c", surface: "course", started_at: "2026-09-22T12:00:00+00:00", guardrails_defined: 0, latest_analysis: { taken_at: "2026-09-30T12:00:00+00:00", recommendation: "inconclusive", blocking: false, is_interim: false, reason_codes: [] } },
      ],
    }),
  });

export const platformRaw = (): SqlSection =>
  section({
    errors_by_release: ok({ total_24h: 2, total_7d: 15, releases: [{ release: "abc123def456", errors_7d: 15, distinct_errors: 4, last_seen: "2026-10-01T10:00:00+00:00" }] }),
    cron_scheduler: ok([
      { job: "collector-discover", schedule: "7 */6 * * *", active: true, last_start: "2026-10-01T07:07:00+00:00", last_status: "succeeded" },
      { job: "collector-recheck", schedule: "*/15 * * * *", active: true, last_start: "2026-10-01T08:00:00+00:00", last_status: "succeeded" },
      { job: "collector-daily", schedule: "30 4 * * *", active: true, last_start: null, last_status: null },
      { job: "paused-job", schedule: "*/10 * * * *", active: false, last_start: null, last_status: null },
    ]),
    effects: {
      discover: ok({ last_effect_at: "2026-10-01T11:00:00+00:00" }),
      process: ok({ last_effect_at: null }),
      recheck: notConnected("public.opportunity_source_snapshots"),
      growth: unavailable("permission denied for table growth_runs"),
      authority: ok({ last_effect_at: "2026-10-01T05:26:00+00:00" }),
      distribution: ok({ last_effect_at: "2026-10-01T09:00:00+00:00" }),
      indexnow: ok({ last_effect_at: null }),
    },
  });

export const discoveryRaw = (): SqlSection => section({ indexnow: ok({ urls_in_ledger: 0, submitted_24h: 0, submitted_7d: 0, last_submitted_at: null }) });

export const sitemaps = {
  rows: [
    { type: "programme", live: true, withOwnPage: 40, listed: 40 },
    { type: "course", live: false, withOwnPage: 12, listed: 0 },
  ],
  totalListed: 40,
  catalogueDate: "2026-10-01",
};
