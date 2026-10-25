import { expect, test } from "@playwright/test";
import type { AuditReport } from "../../src/domain/learn/course";
import { buildBilling } from "../../src/lib/control-room/sections/billing";
import { buildCareer } from "../../src/lib/control-room/sections/career";
import { buildDiscovery } from "../../src/lib/control-room/sections/discovery";
import { buildGrowth, guardrailStatus } from "../../src/lib/control-room/sections/growth";
import { buildLearning, failedSql } from "../../src/lib/control-room/sections/learning";
import { buildMastery } from "../../src/lib/control-room/sections/mastery";
import { buildOpportunity } from "../../src/lib/control-room/sections/opportunity";
import { buildPlatform, expectedIntervalMinutes, judgeCron } from "../../src/lib/control-room/sections/platform";
import { buildVerification } from "../../src/lib/control-room/sections/verification";
import { buildCourseQuality, staleReviews, type CourseQualityInput } from "../../src/lib/control-room/course-quality";
import type { SectionView, Tile } from "../../src/lib/control-room/model";
import * as fx from "./controlroom-fixtures";

const tile = (v: SectionView, id: string): Tile => {
  const t = v.tiles.find((x) => x.id === id);
  if (!t) throw new Error(`no tile ${id} in ${v.id}: ${v.tiles.map((x) => x.id).join(",")}`);
  return t;
};
const table = (v: SectionView, id: string) => {
  const t = v.tables.find((x) => x.id === id);
  if (!t) throw new Error(`no table ${id} in ${v.id}`);
  return t;
};

const auditReport = (failing: Array<{ slug: string; problems: string[] }> = []): AuditReport => ({
  counts: { courses: 3, modules: 12, lessons: 30, objectives: 0, exercises: 0, checkpoints: 0, assessmentItems: 30, assessments: 3, projects: 3, simulations: 0, roleMappings: 3, skillMappings: 6, lessonWords: 0, references: 3 },
  matrixTotal: 4,
  authoredSlugs: ["course-a", "course-b", "course-c"],
  missingSlugs: ["course-d"],
  results: [{ slug: "course-a", ok: true, problems: [] }, { slug: "course-b", ok: true, problems: [] }, ...failing.map((f) => ({ slug: f.slug, ok: false, problems: f.problems }))],
  crossCourseProblems: [],
  passing: 2,
});
const quality = (failing = [{ slug: "course-c", problems: ["only 6 lessons", "assessment has 8 items", "contains placeholder language", "lessons x and y are near-duplicates"] }]): CourseQualityInput => ({
  report: auditReport(failing),
  matrix: [
    { slug: "course-a", school: "ai", schoolName: "AI" }, { slug: "course-b", school: "ai", schoolName: "AI" },
    { slug: "course-c", school: "sw", schoolName: "Software" }, { slug: "course-d", school: "sw", schoolName: "Software" },
  ],
  courses: [
    { slug: "course-a", title: "A", version: "1.0.0", reviewVolatility: "high", lastReviewed: "2026-06-01" },
    { slug: "course-b", title: "B", version: "1.0.0", reviewVolatility: "low", lastReviewed: "2026-06-01" },
    { slug: "course-c", title: "C", version: "1.0.0", reviewVolatility: "medium", lastReviewed: "2025-12-01" },
  ],
});

const allViews = (): SectionView[] => [
  buildOpportunity(fx.opportunityRaw()),
  buildVerification(fx.verificationRaw()),
  buildBilling(fx.billingRaw()),
  buildLearning(fx.learningRaw(), null, quality(), fx.AS_OF),
  buildCareer(fx.careerRaw()),
  buildMastery(fx.masteryRaw()),
  buildGrowth(fx.growthRaw()),
  buildDiscovery(fx.discoveryRaw(), null, fx.sitemaps, fx.AS_OF),
  buildPlatform(fx.platformRaw()),
];

test.describe("control room sections: contract for every tile", () => {
  test("every tile in every section states definition, window, source, as-of and confidence", () => {
    for (const v of allViews()) {
      expect(v.tiles.length, v.id).toBeGreaterThan(0);
      for (const t of v.tiles) {
        for (const k of ["definition", "window", "source", "asOf", "confidence"] as const) expect(t[k], `${v.id}/${t.id}.${k}`).toBeTruthy();
        expect(t.label, `${v.id}/${t.id}`).toBeTruthy();
      }
    }
  });

  test("a tile never has both a measurement and a missing/unavailable state", () => {
    for (const v of allViews()) for (const t of v.tiles) if (t.state !== "ok") expect(t.value, `${v.id}/${t.id}`).toBeNull();
  });

  test("no user id or email can appear in any rendered view model", () => {
    const text = JSON.stringify(allViews());
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(text).not.toMatch(/@[a-z0-9-]+\.(com|test|org|ng)\b/i);
  });

  test("every table has a caption and column headers, and rows match the header width", () => {
    for (const v of allViews()) for (const t of v.tables) {
      expect(t.caption, `${v.id}/${t.id}`).toBeTruthy();
      expect(t.columns.length).toBeGreaterThan(0);
      for (const r of t.rows) expect(r.length, `${v.id}/${t.id}`).toBe(t.columns.length);
    }
  });
});

test.describe("control room sections: opportunity", () => {
  const v = buildOpportunity(fx.opportunityRaw());
  test("queue, runs, cycles, coverage, deadline-not-found and failed sources", () => {
    expect(tile(v, "queue")).toMatchObject({ value: "3", state: "ok" });
    expect(tile(v, "queue").detail).toContain("5.0 d");
    expect(tile(v, "last-recheck").value).toBe("never recorded");
    expect(tile(v, "last-discover").value).toBe("1 h ago");
    expect(tile(v, "cycles-live")).toMatchObject({ value: "3", tone: "attention" });
    expect(tile(v, "cycles-live").detail).toContain("1 past deadline (stale)");
    expect(tile(v, "recheck-coverage").value).toBe("50% in 7 d");
    expect(tile(v, "deadline-not-found")).toMatchObject({ value: "1", tone: "attention" });
    expect(tile(v, "failed-sources").value).toBe("1");
    expect(table(v, "failed-sources-list").rows[0]).toEqual(["cycle:cr-1", "example.org", "unavailable", "3", "24 h ago", "503"]);
    expect(table(v, "funnel").rows).toHaveLength(3);
    expect(table(v, "reasons-30d").rows[0]).toEqual(["rejected", "official page unreadable", "2"]);
  });

  test("a missing collector table is 'not connected', not zeros, and does not affect other tiles", () => {
    const raw = fx.opportunityRaw();
    raw.metrics.last_runs = fx.notConnected("public.collector_state");
    raw.metrics.recheck_coverage = fx.notConnected("public.opportunity_sources");
    const view = buildOpportunity(raw);
    for (const id of ["last-discover", "last-process", "last-recheck"]) expect(tile(view, id)).toMatchObject({ state: "not_connected", value: null });
    expect(tile(view, "recheck-coverage")).toMatchObject({ state: "not_connected", value: null });
    expect(tile(view, "queue")).toMatchObject({ state: "ok", value: "3" });
    expect(view.state).toBe("partial");
  });

  test("zero live cycles reads 'no live cycles', never 0% coverage", () => {
    const raw = fx.opportunityRaw();
    raw.metrics.recheck_coverage = fx.ok({ live_cycles: 0, checked_7d: 0, checked_30d: 0, share_7d_pct: null, share_30d_pct: null });
    expect(tile(buildOpportunity(raw), "recheck-coverage").value).toBe("no live cycles");
  });
});

test.describe("control room sections: verification, billing, platform", () => {
  test("verification: strict verified, flags and material changes come straight from the read model", () => {
    const v = buildVerification(fx.verificationRaw());
    expect(tile(v, "strict-verified")).toMatchObject({ value: "0", tone: "attention" });
    expect(tile(v, "open-flags").value).toBe("1");
    expect(tile(v, "material-changes")).toMatchObject({ value: "1", tone: "attention" });
    expect(tile(v, "evidence").value).toBe("0");
  });

  test("billing: aggregate only, k-floored, recurring billing says 'not enabled' when the tables are absent", () => {
    const v = buildBilling(fx.billingRaw());
    expect(tile(v, "plans").value).toBe("withheld");
    expect(table(v, "plan-table").rows).toEqual([["Free", "6"]]);
    expect(table(v, "plan-table").note).toContain("fewer than 5");
    const rec = tile(v, "recurring");
    expect(rec).toMatchObject({ state: "not_connected", value: null });
    expect(rec.reason).toContain("recurring billing not enabled");
    expect(tile(v, "webhooks").value).toBe("no events recorded");
    expect(JSON.stringify(v)).not.toMatch(/user_id|email|authorization|paystack_/i);
  });

  test("billing: recurring subscriptions render when the tables exist, with the floor applied", () => {
    const v = buildBilling(fx.billingRaw(fx.ok({ plans_active: 1, subscriptions: fx.floored([{ label: "active", n: 8 }, { label: "past_due", n: 2 }], 1) })));
    const rec = tile(v, "recurring");
    expect(rec.state).toBe("ok");
    expect(rec.value).toBe("withheld");
    expect(rec.detail).toContain("active 8");
    expect(rec.detail).not.toContain("past due");
  });

  test("platform: cron judgement, effects and per-row honesty", () => {
    const v = buildPlatform(fx.platformRaw());
    expect(tile(v, "errors")).toMatchObject({ value: "2", tone: "attention" });
    expect(table(v, "errors-by-release").rows[0]![0]).toBe("abc123def456");
    const jobs = Object.fromEntries(table(v, "cron-jobs").rows.map((r) => [r[0]!, r[4]!]));
    expect(jobs).toEqual({ "collector-discover": "on schedule", "collector-recheck": "late", "collector-daily": "no run recorded in 7 days", "paused-job": "paused" });
    const effects = Object.fromEntries(table(v, "job-effects").rows.map((r) => [r[0]!, r[1]!]));
    expect(effects["collector-recheck"]).toBe("not connected");
    expect(effects["growth runs"]).toBe("unavailable: permission denied for table growth_runs");
    expect(effects["collector-process"]).toBe("never recorded");
    expect(tile(v, "cron").value).toBe("1 of 3 on schedule");
  });

  test("platform: an unreadable cron schema is stated, not guessed", () => {
    const raw = fx.platformRaw();
    raw.metrics.cron_scheduler = fx.notConnected("cron.job", "cron.job_run_details");
    const v = buildPlatform(raw);
    expect(tile(v, "cron")).toMatchObject({ state: "not_connected", value: null });
    expect(table(v, "cron-jobs")).toMatchObject({ state: "not_connected", rows: [] });
  });

  test("cron cadence parsing and judgement", () => {
    expect(expectedIntervalMinutes("*/10 * * * *")).toBe(10);
    expect(expectedIntervalMinutes("7 */6 * * *")).toBe(360);
    expect(expectedIntervalMinutes("25 * * * *")).toBe(60);
    expect(expectedIntervalMinutes("30 4 * * *")).toBe(1440);
    expect(expectedIntervalMinutes("0 9 * * 1")).toBeNull();
    expect(expectedIntervalMinutes("garbage")).toBeNull();
    expect(judgeCron({ schedule: "*/15 * * * *", active: true, lastStart: "2026-10-01T11:50:00+00:00" }, fx.AS_OF)).toBe("on schedule");
    expect(judgeCron({ schedule: "*/15 * * * *", active: true, lastStart: "2026-10-01T11:00:00+00:00" }, fx.AS_OF)).toBe("late");
    expect(judgeCron({ schedule: "0 9 * * 1", active: true, lastStart: null }, fx.AS_OF)).toBe("cadence not judged");
  });
});

test.describe("control room sections: learning", () => {
  test("course quality gate lists failing courses with problems and shows authored vs matrix", () => {
    const v = buildLearning(fx.learningRaw(), null, quality(), fx.AS_OF);
    expect(tile(v, "course-gate")).toMatchObject({ value: "2 of 3 pass", tone: "critical" });
    expect(tile(v, "course-matrix")).toMatchObject({ value: "3 of 4" });
    const failing = table(v, "course-failing");
    expect(failing.rows).toHaveLength(1);
    expect(failing.rows[0]![0]).toBe("course-c");
    expect(failing.rows[0]![1]).toContain("only 6 lessons");
    expect(failing.rows[0]![1]).toContain("(+1 more)");
    expect(table(v, "course-schools").rows).toEqual([["AI", "2", "2", "2"], ["Software", "2", "1", "0"]]);
  });

  test("stale reviews depend on reviewVolatility", () => {
    const s = staleReviews(quality().courses, "2026-10-01T12:00:00+00:00");
    // high: 122 d > 90 (stale); low: 122 d < 365 (fresh); medium: 304 d > 180 (stale)
    expect(s.map((x) => x.slug)).toEqual(["course-c", "course-a"]);
    expect(s[0]).toMatchObject({ volatility: "medium", ageDays: 304, overdueDays: 124 });
    const v = buildLearning(fx.learningRaw(), null, quality(), fx.AS_OF);
    expect(tile(v, "course-stale").value).toBe("2");
  });

  test("k-anonymity: a course with fewer than 5 learners is never named", () => {
    const v = buildLearning(fx.learningRaw(), null, quality(), fx.AS_OF);
    expect(table(v, "enrollments-by-course").rows).toEqual([["course-a", "6"]]);
    expect(JSON.stringify(v)).not.toContain("course-b\",\"1");
    expect(tile(v, "enrollments").detail).toContain("fewer than 5 enrolments");
    expect(tile(v, "abandonment").value).toBe("fewer than 5");
  });

  test("a pass rate is shown only when 5 or more graded attempts exist", () => {
    const v = buildLearning(fx.learningRaw(), null, quality(), fx.AS_OF);
    expect(tile(v, "assessments").value).toBe("80%");
    expect(tile(v, "assessments").detail).toContain("90 d: withheld");
  });

  test("when the database read fails the content-derived tiles still render and the rest say unavailable", () => {
    const v = buildLearning(null, "connection refused", quality(), fx.AS_OF);
    expect(tile(v, "course-gate").state).toBe("ok");
    expect(tile(v, "enrollments")).toMatchObject({ state: "unavailable", value: null, reason: "unavailable: connection refused" });
    expect(v.state).toBe("partial");
  });

  test("when course files cannot be read the database tiles still render", () => {
    const v = buildLearning(fx.learningRaw(), null, { error: "matrix.json is not available" }, fx.AS_OF);
    expect(tile(v, "course-gate")).toMatchObject({ state: "unavailable", reason: "unavailable: matrix.json is not available" });
    expect(tile(v, "enrollments").state).toBe("ok");
  });

  test("failedSql marks every metric unavailable", () => {
    const s = failedSql(fx.AS_OF, "x", ["a", "b"]);
    expect(Object.values(s.metrics)).toEqual([{ state: "unavailable", reason: "x" }, { state: "unavailable", reason: "x" }]);
  });

  test("a passing curriculum reports no failing courses", () => {
    const { tables } = buildCourseQuality({ ...quality([]), report: { ...auditReport([]), passing: 2 } }, fx.AS_OF);
    expect(tables[0]!.empty).toBe("Every authored course passes the quality gate.");
  });
});

test.describe("control room sections: career and mastery", () => {
  test("career: aggregate only with the floor, no_course is a content-gap signal", () => {
    const v = buildCareer(fx.careerRaw());
    expect(tile(v, "goals").value).toBe("withheld");
    expect(table(v, "goals-by-role").rows).toEqual([["role-a", "6"]]);
    expect(table(v, "readiness").rows).toEqual([["Building", "7"]]);
    expect(tile(v, "no-course")).toMatchObject({ value: "7", tone: "attention" });
    expect(tile(v, "no-course").detail).toContain("ai.prompting");
    expect(table(v, "no-course-skills").rows).toEqual([["ai.prompting", "7"]]);
    expect(tile(v, "interview").value).toBe("0");
  });

  test("career: a database that applies no floor still cannot leak a small group", () => {
    const raw = fx.careerRaw();
    raw.metrics.goals_by_role = fx.ok([{ label: "role-a", n: 40 }, { label: "role-rare", n: 2 }]);
    raw.metrics.no_course = fx.ok({ goals: fx.scalar(3), by_skill: [{ label: "sw.rare-skill", n: 3 }] });
    const v = buildCareer(raw);
    expect(JSON.stringify(v)).not.toContain("role-rare");
    expect(JSON.stringify(v)).not.toContain("sw.rare-skill");
    expect(tile(v, "no-course").value).toBe("fewer than 5");
  });

  test("mastery: queue, acceptance by authority and hidden authorities", () => {
    const v = buildMastery(fx.masteryRaw());
    expect(tile(v, "review-queue").value).toBe("5");
    expect(tile(v, "review-queue").detail).toContain("30.5 h");
    expect(table(v, "acceptance").rows).toEqual([["rubric", "12", "9", "75%"]]);
    expect(table(v, "acceptance").note).toContain("fewer than 5 decisions");
    expect(tile(v, "mastery-assessments").value).toBe("withheld (fewer than 5 attempts)");
    expect(table(v, "submissions-status").rows).toEqual([["accepted", "9"], ["pending review", "5"]]);
  });

  test("mastery: an authority with fewer than 5 decisions is dropped even if the database returned it", () => {
    const raw = fx.masteryRaw();
    raw.metrics.acceptance_by_authority = fx.ok([{ label: "reviewer", decided: 2, accepted: 1, acceptance_rate_pct: 50 }]);
    expect(table(buildMastery(raw), "acceptance").rows).toEqual([]);
  });
});

test.describe("control room sections: growth and discovery", () => {
  const v = buildGrowth(fx.growthRaw());
  test("growth, newsroom, distribution dead-letter, referrals, widgets", () => {
    expect(tile(v, "growth-runs").value).toBe("daily: completed");
    expect(tile(v, "signals").value).toBe("40");
    expect(tile(v, "newsroom").value).toBe("20");
    expect(tile(v, "distribution")).toMatchObject({ value: "2 dead-letter", tone: "attention" });
    expect(tile(v, "referrals").value).toBe("withheld");
    expect(tile(v, "referrals").detail).toContain("5 activated");
    expect(tile(v, "widgets").value).toBe("30");
    expect(table(v, "demand-top").rows[0]).toContain("Chevening deadline");
    expect(table(v, "demand-top").rows[0]![5]).toContain("demand 0.5");
    expect(table(v, "decisions").rows[0]![4]).toBe("none recorded");
  });

  test("a failed growth run is critical", () => {
    const raw = fx.growthRaw();
    raw.metrics.runs = fx.ok({ last: { kind: "weekly", status: "failed", started_at: fx.AS_OF }, by_status_30d: { failed: 1 } });
    expect(tile(buildGrowth(raw), "growth-runs")).toMatchObject({ value: "weekly: failed", tone: "critical" });
  });

  test("experiment guardrail status comes only from the latest analysis; none recorded is never 'clear'", () => {
    const rows = Object.fromEntries(table(v, "running-experiments").rows.map((r) => [r[0]!, r[3]!]));
    expect(rows["exp-a"]).toContain("blocking: srm");
    expect(rows["exp-b"]).toBe("no analysis recorded (1 guardrail defined)");
    expect(rows["exp-c"]).toContain("not blocking in the latest final analysis");
    expect(rows["exp-c"]).toContain("no guardrails defined");
    expect(tile(v, "experiments")).toMatchObject({ value: "3 running", tone: "critical" });
    expect(guardrailStatus({ guardrails_defined: 0, latest_analysis: null }).text).toBe("no analysis recorded (no guardrails defined)");
  });

  test("a missing growth table blanks only its own tile", () => {
    const raw = fx.growthRaw();
    raw.metrics.widgets = fx.notConnected("public.widget_daily_counts");
    const view = buildGrowth(raw);
    expect(tile(view, "widgets")).toMatchObject({ state: "not_connected", value: null });
    expect(tile(view, "signals").state).toBe("ok");
  });

  test("discovery: sitemap counts and IndexNow, with Search Console and public API usage explicitly not connected", () => {
    const d = buildDiscovery(fx.discoveryRaw(), null, fx.sitemaps, fx.AS_OF);
    expect(tile(d, "sitemap-urls").value).toBe("40");
    expect(tile(d, "indexnow").value).toBe("nothing submitted yet");
    expect(tile(d, "search-console")).toMatchObject({ state: "not_connected", value: null });
    expect(tile(d, "search-console").reason).toContain("not connected");
    expect(tile(d, "public-api-usage")).toMatchObject({ state: "not_connected", value: null });
    expect(table(d, "sitemap-types").rows).toEqual([["programme", "live", "40", "40"], ["course", "not live (feature flag)", "12", "0"]]);
    expect(JSON.stringify(d)).not.toMatch(/impressions: \d|clicks: \d/);
  });

  test("discovery: a failed sitemap loader and a failed database read are each isolated", () => {
    const a = buildDiscovery(fx.discoveryRaw(), null, { error: "entity index failed" }, fx.AS_OF);
    expect(tile(a, "sitemap-urls")).toMatchObject({ state: "unavailable", value: null });
    expect(tile(a, "indexnow").state).toBe("ok");
    const b = buildDiscovery(null, "timed out after 8 s", fx.sitemaps, fx.AS_OF);
    expect(tile(b, "indexnow")).toMatchObject({ state: "unavailable", reason: "unavailable: timed out after 8 s" });
    expect(tile(b, "sitemap-urls").state).toBe("ok");
  });
});
