import { expect, test } from "@playwright/test";
import type { EvidenceChange, EvidenceRecorder } from "../../src/lib/learn/types";
import { diagnose } from "../../src/domain/career/diagnosis";
import { findRole } from "../../src/lib/career/framework";
import { memoryCareer } from "../../src/lib/career/memory-store";
import { recomputeCareer, recomputeCareerSafely, withCareerRecompute } from "../../src/lib/career/recompute";
import { loadChanges, loadCareerOverview } from "../../src/lib/career/service";
import { buildSnapshot, snapshotDelta, stateHash, type SnapshotData } from "../../src/lib/career/snapshot";
import { summarizeCareerState } from "../../src/lib/career/state";
import { fakeDeps, ROLE } from "./career-app-fixture";

const U = "11111111-1111-4111-8111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";

async function withGoal(user = U, role = ROLE) {
  const m = memoryCareer();
  await m.forUser(user).save({ roleId: role, makePrimary: false, seniority: "entry", geography: null, horizonMonths: 12, workStyle: null, constraints: null });
  return m;
}
const tick = (m: ReturnType<typeof memoryCareer>, minutes: number) => (m.clock.now = new Date(Date.parse("2026-10-25T10:00:00Z") + minutes * 60_000).toISOString());

test.describe("recompute after an evidence change", () => {
  test("no goal: nothing is stored and the result says why", async () => {
    const m = memoryCareer();
    const r = await recomputeCareer(U, fakeDeps(m));
    expect(r).toMatchObject({ skipped: "no_goal", stored: false, snapshot: null, delta: null });
    expect(m.snapshotsAll).toHaveLength(0);
  });

  test("first run stores one snapshot; an unchanged state is not stored again", async () => {
    const m = await withGoal();
    const a = await recomputeCareer(U, fakeDeps(m));
    expect(a.stored).toBe(true);
    expect(a.delta?.first).toBe(true);
    tick(m, 5);
    const b = await recomputeCareer(U, fakeDeps(m));
    expect(b.stored).toBe(false);
    expect(m.snapshotsAll).toHaveLength(1);
  });

  test("new evidence appends a snapshot whose delta names the skills that moved, the coverage and the label", async () => {
    const m = await withGoal();
    await recomputeCareer(U, fakeDeps(m));
    tick(m, 10);
    m.addEvidence(U, { skill: "ai.prompt-design", kind: "lesson_completed", authority: "system" });
    const r = await recomputeCareer(U, fakeDeps(m));
    expect(r.stored).toBe(true);
    const up = r.delta!.skillsUp.find((s) => s.skill === "ai.prompt-design")!;
    expect(up).toMatchObject({ from: "unknown", to: "learning", fromLabel: "No evidence", toLabel: "Learning", name: "Prompt design" });
    expect(r.delta!.coverage!.change).toBeGreaterThan(0);
    expect(r.delta!.summary.join(" ")).toMatch(/Prompt design: No evidence to Learning/);
    expect(m.snapshotsAll).toHaveLength(2);
    tick(m, 20);
    m.addEvidence(U, { skill: "ai.prompt-design", kind: "assessment_passed", authority: "system", sourceRef: "course:x@1" });
    const r2 = await recomputeCareer(U, fakeDeps(m));
    expect(r2.delta!.skillsUp[0]).toMatchObject({ from: "learning", to: "assessed" });
  });

  test("the snapshot equals the live deterministic diagnosis (counts, label, coverage, levels)", async () => {
    const m = await withGoal();
    m.addEvidence(U, { skill: "ai.api-and-json-handling", kind: "assessment_passed", authority: "system", sourceRef: "a" });
    m.addEvidence(U, { skill: "ai.automation-workflow-design", kind: "self_declared", authority: "learner", sourceRef: "self" });
    const r = await recomputeCareer(U, fakeDeps(m));
    const ref = findRole(ROLE)!;
    const d = diagnose(ref.framework, ROLE, await m.evidenceOf(U));
    expect(r.snapshot).toMatchObject({ label: d.label, coverage: d.coverage, metCount: d.met.length, gapCount: d.gaps.length, roleId: ROLE });
    expect(r.snapshot!.levels["ai.api-and-json-handling"]).toBe("assessed");
    expect(r.snapshot!.levels["ai.automation-workflow-design"]).toBe("exposed");
    expect(r.snapshot!.unknownCount).toBe(d.requirements.filter((x) => x.level === "unknown").length);
  });

  test("a changed primary goal gets its own history; there is no cross-goal delta", async () => {
    const m = await withGoal();
    await recomputeCareer(U, fakeDeps(m));
    tick(m, 5);
    const store = m.forUser(U);
    await store.save({ roleId: "llm-application-engineer", makePrimary: true, seniority: null, geography: null, horizonMonths: null, workStyle: null, constraints: null });
    const r = await recomputeCareer(U, fakeDeps(m));
    expect(r.stored).toBe(true);
    expect(r.snapshot!.roleId).toBe("llm-application-engineer");
    expect(r.delta!.first).toBe(true);
    expect(new Set(m.snapshotsAll.map((s) => s.goalId)).size).toBe(2);
  });

  test("a goal whose role left the framework is skipped, not guessed", async () => {
    const m = await withGoal();
    m.goals = m.goals.map((g) => ({ ...g, roleId: "retired-role" }));
    expect((await recomputeCareer(U, fakeDeps(m))).skipped).toBe("unknown_role");
  });

  test("recomputing for one learner never reads or writes another learner's snapshots", async () => {
    const m = await withGoal(U);
    await m.forUser(V).save({ roleId: ROLE, makePrimary: false, seniority: null, geography: null, horizonMonths: null, workStyle: null, constraints: null });
    m.addEvidence(V, { skill: "ai.prompt-design", kind: "assessment_passed", authority: "system", sourceRef: "a" });
    await recomputeCareer(U, fakeDeps(m));
    const mine = m.snapshotsAll.filter((s) => s.userId === U);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.levels["ai.prompt-design"]).toBe("unknown");
    expect(m.snapshotsAll.filter((s) => s.userId === V)).toHaveLength(0);
  });

  test("the store refuses a snapshot for a goal that is not the user's", async () => {
    const m = await withGoal(U);
    const goal = m.goals[0]!;
    const snap = buildSnapshot(goal.id, diagnose(findRole(ROLE)!.framework, ROLE, []), { kind: "learn", skill: null, courseSlug: null, title: "t", because: [] });
    await expect(m.admin.appendSnapshot(V, snap)).rejects.toThrow(/does not belong/);
  });
});

test.describe("hooks never break the learner's flow", () => {
  test("recomputeCareerSafely swallows a failure and returns null", async () => {
    const m = await withGoal();
    const deps = fakeDeps(m);
    deps.evidence = async () => {
      throw new Error("ledger down");
    };
    const quiet = console.error;
    console.error = () => {};
    try {
      expect(await recomputeCareerSafely(U, deps)).toBeNull();
    } finally {
      console.error = quiet;
    }
  });

  test("withCareerRecompute returns Learn's own result unchanged and recomputes only when something was recorded", async () => {
    const m = await withGoal();
    const calls: string[] = [];
    const written: EvidenceChange[] = [{ skill: "ai.prompt-design", kind: "lesson_completed", recorded: true, before: "unknown", after: "learning" }];
    const inner: EvidenceRecorder = {
      async record(user, intents) {
        calls.push(user);
        if (intents.length) m.addEvidence(user, { skill: "ai.prompt-design", kind: "lesson_completed", authority: "system", sourceRef: "l1" });
        return intents.length ? written : [];
      },
    };
    const wrapped = withCareerRecompute(inner, fakeDeps(m));
    expect(await wrapped.record(U, [])).toEqual([]);
    expect(m.snapshotsAll).toHaveLength(0);
    const out = await wrapped.record(U, [{ skill: "ai.prompt-design", kind: "lesson_completed", sourceRef: "l1", courseSlug: "x", courseVersion: "1.0.0" }]);
    expect(out).toBe(written);
    expect(m.snapshotsAll).toHaveLength(1);
    expect(m.snapshotsAll[0]!.levels["ai.prompt-design"]).toBe("learning");
  });

  test("when recompute fails the wrapper still returns Learn's result", async () => {
    const m = await withGoal();
    const deps = fakeDeps(m);
    deps.admin = { ...m.admin, snapshots: async () => { throw new Error("db down"); } };
    const written: EvidenceChange[] = [{ skill: "ai.prompt-design", kind: "lesson_completed", recorded: true, before: "unknown", after: "learning" }];
    const quiet = console.error;
    console.error = () => {};
    try {
      const out = await withCareerRecompute({ record: async () => written }, deps).record(U, [{ skill: "ai.prompt-design", kind: "lesson_completed", sourceRef: "l1", courseSlug: "x", courseVersion: "1.0.0" }]);
      expect(out).toBe(written);
    } finally {
      console.error = quiet;
    }
  });
});

test.describe("what changed since last time", () => {
  const base: SnapshotData = { goalId: "g", roleId: "r", label: "Missing Skill", coverage: 10, metCount: 0, gapCount: 5, unknownCount: 5, nbaKind: "learn", nbaSkill: "a.x", levels: { "a.x": "unknown", "a.y": "learning" }, frameworkVersion: "1" };
  const nm = (s: string) => s.toUpperCase();

  test("first snapshot has nothing to compare", () => {
    const d = snapshotDelta(null, base, nm);
    expect(d.first).toBe(true);
    expect(d.skillsUp).toEqual([]);
  });
  test("label, coverage, skills up, newly met and next-action changes are all reported", () => {
    const next: SnapshotData = { ...base, label: "Building", coverage: 35, metCount: 1, nbaKind: "assess", nbaSkill: "a.y", levels: { "a.x": "assessed", "a.y": "learning" } };
    const d = snapshotDelta(base, next, nm);
    expect(d.label).toEqual({ from: "Missing Skill", to: "Building" });
    expect(d.coverage).toEqual({ from: 10, to: 35, change: 25 });
    expect(d.skillsUp.map((s) => [s.name, s.fromLabel, s.toLabel])).toEqual([["A.X", "No evidence", "Assessed"]]);
    expect(d.metChange).toBe(1);
    expect(d.nextAction).toEqual({ from: { kind: "learn", skill: "a.x" }, to: { kind: "assess", skill: "a.y" } });
    expect(d.summary[0]).toMatch(/Missing Skill to Building/);
  });
  test("a level that goes down is reported honestly with the reason (evidence is never removed)", () => {
    const d = snapshotDelta({ ...base, levels: { "a.y": "assessed" } }, { ...base, levels: { "a.y": "learning" } }, nm);
    expect(d.skillsDown).toHaveLength(1);
    expect(d.summary.join(" ")).toMatch(/evidence is never removed/);
  });
  test("different goals are not compared", () => {
    const d = snapshotDelta(base, { ...base, goalId: "g2", roleId: "r2" }, nm);
    expect(d.differentGoal).toBe(true);
    expect(d.skillsUp).toEqual([]);
  });
  test("identical states produce an empty summary", () => {
    expect(snapshotDelta(base, { ...base }, nm).summary).toEqual([]);
  });
  test("the state hash ignores key order and distinguishes real changes", () => {
    const a = stateHash(base);
    expect(stateHash({ ...base, levels: { "a.y": "learning", "a.x": "unknown" } })).toBe(a);
    expect(stateHash({ ...base, coverage: 11 })).not.toBe(a);
    expect(stateHash({ ...base, levels: { ...base.levels, "a.x": "exposed" } })).not.toBe(a);
  });
});

test.describe("the services built on it", () => {
  test("reading the overview persists the live state once, and the delta appears after evidence changes", async () => {
    const m = await withGoal();
    const deps = fakeDeps(m);
    const first = await loadCareerOverview(U, m.forUser(U), deps, { persist: true });
    expect(first.primary!.history).toHaveLength(1);
    const again = await loadCareerOverview(U, m.forUser(U), deps, { persist: true });
    expect(again.primary!.history).toHaveLength(1);
    tick(m, 30);
    m.addEvidence(U, { skill: "ai.prompt-design", kind: "assessment_passed", authority: "system", sourceRef: "a" });
    const third = await loadCareerOverview(U, m.forUser(U), deps, { persist: true });
    expect(third.primary!.history).toHaveLength(2);
    expect(third.primary!.changes.skillsUp.map((s) => s.skill)).toContain("ai.prompt-design");
    const ch = await loadChanges(U, m.forUser(U), deps);
    expect(ch.history).toHaveLength(2);
    expect(ch.delta!.skillsUp.map((s) => s.skill)).toContain("ai.prompt-design");
  });

  test("reading without persist writes nothing", async () => {
    const m = await withGoal();
    await loadCareerOverview(U, m.forUser(U), fakeDeps(m));
    expect(m.snapshotsAll).toHaveLength(0);
  });

  test("a failing snapshot write does not break the page", async () => {
    const m = await withGoal();
    const deps = fakeDeps(m);
    deps.admin = { ...m.admin, appendSnapshot: async () => { throw new Error("db down"); } };
    const quiet = console.error;
    console.error = () => {};
    try {
      const o = await loadCareerOverview(U, m.forUser(U), deps, { persist: true });
      expect(o.primary).not.toBeNull();
    } finally {
      console.error = quiet;
    }
  });

  test("summarizeCareerState gives the Career Twin goal, label, coverage, gaps, next action and the last delta; unknown stays unknown", async () => {
    const empty = await summarizeCareerState(U, fakeDeps(memoryCareer()));
    expect(empty).toMatchObject({ hasGoal: false, goal: null, label: null, coverage: null, gaps: [], nextBestAction: null, lastDelta: null });
    expect(empty.disclaimer).toMatch(/not a hiring probability/i);

    const m = await withGoal();
    await recomputeCareer(U, fakeDeps(m));
    tick(m, 10);
    m.addEvidence(U, { skill: "ai.prompt-design", kind: "lesson_completed", authority: "system" });
    await recomputeCareer(U, fakeDeps(m));
    const s = await summarizeCareerState(U, fakeDeps(m));
    expect(s.hasGoal).toBe(true);
    expect(s.goal).toMatchObject({ roleId: ROLE, roleName: "AI Automation Specialist", seniority: "entry", horizonMonths: 12 });
    expect(s.label).toBe("Missing Skill");
    expect(typeof s.coverage).toBe("number");
    expect(s.gaps.length).toBeGreaterThan(0);
    expect(s.gaps.length).toBeLessThanOrEqual(10);
    expect(s.nextBestAction!.because.length).toBeGreaterThan(0);
    expect(s.lastDelta!.skillsUp.map((x) => x.skill)).toContain("ai.prompt-design");
    expect(s.lastSnapshotAt).toBeTruthy();
  });

  test("summarizeCareerState reads only the id it is given", async () => {
    const m = await withGoal(U);
    m.addEvidence(V, { skill: "ai.prompt-design", kind: "assessment_passed", authority: "system", sourceRef: "a" });
    const s = await summarizeCareerState(U, fakeDeps(m));
    expect(s.gaps.find((g) => g.skill === "ai.prompt-design")!.level).toBe("unknown");
    const none = await summarizeCareerState(V, fakeDeps(m));
    expect(none.hasGoal).toBe(false);
  });
});
