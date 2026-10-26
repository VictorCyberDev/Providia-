import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { emptyFacts, emptyInterviewState, emptyPrefs } from "../../src/domain/launch";
import { learningFor, loadTwinFor, loadTwinPayload, rowsFrom, type LearnReads, type TwinDeps } from "../../src/lib/twin/server";
import type { LaunchData } from "../../src/lib/launch/data";
import { ev, ROLE } from "./twin-fixture";

const ME = "00000000-0000-0000-0000-00000000aaaa";
const NOW = new Date("2026-10-25T10:00:00.000Z");

function launchData(): LaunchData {
  return { goal: null, diagnosis: null, evidence: [ev(ROLE.requirements[0]!.skill, "assessment_passed")], catalog: [], enrollments: [], profile: { facts: emptyFacts(), prefs: emptyPrefs(), stated: false }, interviews: emptyInterviewState() };
}

/** Every reader records the user id it was called with, so the tests can prove nothing else is ever read. */
function spyDeps(over: Partial<TwinDeps> = {}) {
  const calls: Array<{ reader: string; userId: string }> = [];
  const deps: TwinDeps = {
    backendReady: () => true,
    learner: async () => ({ id: ME }),
    launch: async (userId) => (calls.push({ reader: "launch", userId }), launchData()),
    career: async (userId) => (calls.push({ reader: "career", userId }), { change: null, lastSnapshotAt: null }),
    learning: async (userId) => (calls.push({ reader: "learning", userId }), []),
    events: async (userId) => (calls.push({ reader: "events", userId }), []),
    todayEdition: () => null,
    now: () => NOW,
    ...over,
  };
  return { deps, calls };
}

test.describe("twin loaders: only the authenticated learner's data", () => {
  test("every reader is called with the session's learner id and nothing else", async () => {
    const { deps, calls } = spyDeps();
    const p = await loadTwinPayload(deps);
    expect(p.account).toBe("ready");
    expect(calls.map((c) => c.reader).sort()).toEqual(["career", "events", "launch", "learning"]);
    expect(new Set(calls.map((c) => c.userId))).toEqual(new Set([ME]));
  });

  test("the loader takes no user input: its only parameter is the dependency seam", () => {
    expect(loadTwinPayload.length).toBe(0); // no required parameters; `deps` is defaulted
    expect(loadTwinFor.length).toBe(2);
  });

  test("signed out: no personal reader is called and no personal field is returned", async () => {
    const { deps, calls } = spyDeps({ learner: async () => null });
    const p = await loadTwinPayload(deps);
    expect(p.account).toBe("signed-out");
    expect(calls).toEqual([]);
    expect(Object.keys(p).sort()).toEqual(["account", "todayEdition"]);
  });

  test("accounts not configured: nothing is read, not even the session", async () => {
    let asked = false;
    const { deps, calls } = spyDeps({ backendReady: () => false, learner: async () => ((asked = true), { id: ME }) });
    const p = await loadTwinPayload(deps);
    expect(p.account).toBe("offline");
    expect(asked).toBe(false);
    expect(calls).toEqual([]);
  });

  test("a failed read is an error state, never 'no evidence' and never 'no goal'", async () => {
    const { deps } = spyDeps({
      events: async () => {
        throw new Error("boom: secret detail");
      },
    });
    const quiet = console.error;
    console.error = () => {};
    const p = await loadTwinPayload(deps).finally(() => (console.error = quiet));
    expect(p.account).toBe("error");
    expect(JSON.stringify(p)).not.toMatch(/secret detail/);
    expect("evidence" in p).toBe(false);
    expect("goal" in p).toBe(false);
  });

  test("a failed session lookup is an error state too", async () => {
    const { deps } = spyDeps({
      learner: async () => {
        throw new Error("auth down");
      },
    });
    const quiet = console.error;
    console.error = () => {};
    const p = await loadTwinPayload(deps).finally(() => (console.error = quiet));
    expect(p.account).toBe("error");
  });

  test("the career reader is only ever given this learner's evidence", async () => {
    const { deps, calls } = spyDeps();
    const ready = await loadTwinFor(ME, deps);
    expect(ready.evidence.length).toBe(1);
    expect(calls.every((c) => c.userId === ME)).toBe(true);
  });

  test("event rows: unknown kinds, bad timestamps and non-string refs are dropped", () => {
    const rows = rowsFrom([
      { kind: "evidence_recorded", occurred_at: "2026-10-24T00:00:00Z", ref: "ai.x", detail: "assessment_passed" },
      { kind: "password_reset", occurred_at: "2026-10-24T00:00:00Z", ref: "x", detail: null },
      { kind: "course_completed", occurred_at: "yesterday", ref: "x", detail: null },
      { kind: "course_completed", occurred_at: "2026-10-24T00:00:00Z", ref: 42, detail: null },
    ]);
    expect(rows.map((r) => r.kind)).toEqual(["evidence_recorded"]);
    expect(rowsFrom(null)).toEqual([]);
  });

  test("source guard: every service-role query in src/lib/twin filters by the learner id, and no page reads the URL to choose whose Twin it is", () => {
    const dir = join(__dirname, "../../src/lib/twin");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const src = readFileSync(join(dir, f), "utf8");
      const queries = src.match(/adminDb\(\)\s*\.from\([^)]*\)[^;]*;/g) ?? [];
      for (const q of queries) expect(q, `${f}: ${q.slice(0, 80)}`).toMatch(/\.eq\("user_id", userId\)/);
    }
    for (const page of ["../../src/app/app/page.tsx", "../../src/app/app/twin/page.tsx"]) {
      const src = readFileSync(join(__dirname, page), "utf8");
      expect(src, page).not.toMatch(/searchParams|params\b|headers\(\)|userId/);
    }
  });
});

test.describe("twin learning reader", () => {
  const course = (slug: string, version = "1.0.0") =>
    ({
      slug,
      title: slug.toUpperCase(),
      version,
      modules: [{ id: "m1", title: "M1", lessons: [{ id: "l1", title: "One", minutes: 10, checkpoint: [] }, { id: "l2", title: "Two", minutes: 15, checkpoint: [] }] }],
    }) as never;

  test("progress and the resume point come from Learn's own rules; older versions and completed courses are handled honestly", async () => {
    const asked: string[] = [];
    const reads: LearnReads = {
      enrollments: async (id) => (asked.push(id), [
        { slug: "a", version: "1.0.0", enrolledAt: "2026-10-01T00:00:00Z", lastLessonId: "l1", lastSeenAt: "2026-10-24T00:00:00Z" },
        { slug: "old", version: "1.0.0", enrolledAt: "2026-10-01T00:00:00Z", lastLessonId: null, lastSeenAt: null },
        { slug: "done", version: "1.0.0", enrolledAt: "2026-10-01T00:00:00Z", lastLessonId: null, lastSeenAt: "2026-10-10T00:00:00Z" },
      ]),
      lessonRows: async (id) => (asked.push(id), [{ lessonId: "l1", passed: true, bestScore: 1, attempts: 1, lastAnswers: [] }]),
      course: (slug) => (slug === "old" ? course("old", "2.0.0") : slug === "a" || slug === "done" ? course(slug) : undefined),
    };
    const items = await learningFor(ME, [{ slug: "done", title: "done", lessonsPassed: 2, lessonsTotal: 2, completed: true }], reads);
    expect(items.map((i) => i.slug)).toEqual(["a", "done"]); // "old" is on a newer version now: progress is never carried across versions
    const a = items[0]!;
    expect(a.lessonsPassed).toBe(1);
    expect(a.lessonsTotal).toBe(2);
    expect(a.resume).toEqual({ id: "l2", title: "Two", href: "/learn/a/l2" });
    expect(a.minutesRemaining).toBe(15);
    expect(items[1]!.completed).toBe(true);
    expect(new Set(asked)).toEqual(new Set([ME]));
  });

  test("every lesson passed means the assessment is the next step", async () => {
    const reads: LearnReads = {
      enrollments: async () => [{ slug: "a", version: "1.0.0", enrolledAt: "2026-10-01T00:00:00Z", lastLessonId: null, lastSeenAt: null }],
      lessonRows: async () => [{ lessonId: "l1", passed: true, bestScore: 1, attempts: 1, lastAnswers: [] }, { lessonId: "l2", passed: true, bestScore: 0.9, attempts: 1, lastAnswers: [] }],
      course: () => course("a"),
    };
    const [a] = await learningFor(ME, [], reads);
    expect(a!.resume).toBeNull();
    expect(a!.href).toBe("/app/learn/a/assessment");
  });
});
