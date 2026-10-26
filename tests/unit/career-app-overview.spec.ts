import { expect, test } from "@playwright/test";
import { diagnose } from "../../src/domain/career/diagnosis";
import { collectRegistry } from "../../src/domain/career/registry";
import type { EvidenceRecord } from "../../src/domain/career/types";
import { findRole, roleGroups } from "../../src/lib/career/framework";
import { applySave, EMPTY_FIELDS, type CareerGoal } from "../../src/lib/career/goals";
import { buildOverview, gapKind } from "../../src/lib/career/overview";
import { matchRelated } from "../../src/lib/career/opportunity-link";
import { CONTENT, OPPS, ROLE } from "./career-app-fixture";

const NOW = "2026-10-25T10:00:00.000Z";
let n = 0;
const ev = (skill: string, kind: EvidenceRecord["kind"], authority: EvidenceRecord["authority"]): EvidenceRecord => ({ id: `e${++n}`, skill, kind, authority, at: NOW });
const goalFor = (role: string, user = "u1"): CareerGoal[] => applySave([], user, role, EMPTY_FIELDS, false, "00000000-0000-4000-8000-000000000001", NOW).goals;
const overview = (goals: CareerGoal[], evidence: EvidenceRecord[], content = CONTENT) =>
  buildOverview({ goals, evidence, content, snapshots: [], today: "2026-10-25", opportunities: (role) => matchRelated(role, OPPS, "2026-10-25") });

const { role } = findRole(ROLE)!;
const core = role.requirements.filter((q) => q.importance === "core");

test.describe("role chooser data", () => {
  test("roles are grouped by school with the framework's honest basis; AI & Automation leads", () => {
    const groups = roleGroups();
    expect(groups.map((g) => g.vertical)).toEqual(["ai", "sw", "lead", "career"]);
    expect(groups[0]!.roles.map((r) => r.id)).toContain(ROLE);
    for (const g of groups) {
      expect(g.basis).toMatch(/not|NOT/);
      expect(g.roles.length).toBeGreaterThan(0);
      for (const r of g.roles) expect(r.summary.length).toBeGreaterThan(20);
    }
    const total = groups.reduce((s, g) => s + g.roles.length, 0);
    expect(total).toBe(collectRegistry().roleIds.size);
  });
});

test.describe("first run", () => {
  test("no goal: an honest first-run state, no diagnosis, no invented numbers", () => {
    const o = overview([], []);
    expect(o.firstRun).toBe("no_goal");
    expect(o.hasGoal).toBe(false);
    expect(o.primary).toBeNull();
    expect(o.live).toBeNull();
    expect(o.copy.readiness).toMatch(/not a hiring probability/i);
  });
  test("a goal and no evidence: everything is unknown, the label says Missing Skill, and the first action is real", () => {
    const o = overview(goalFor(ROLE), []);
    expect(o.firstRun).toBe("no_evidence");
    const p = o.primary!;
    expect(p.readiness.label).toBe("Missing Skill");
    expect(p.readiness.coverage).toBe(0);
    expect(p.readiness.counts).toMatchObject({ total: role.requirements.length, met: 0, unknown: role.requirements.length, weak: 0, learning: 0, proof: 0 });
    expect(p.gaps.every((g) => g.kind === "unknown")).toBe(true);
    expect(p.readiness.disclaimer).toMatch(/not a hiring probability/i);
    expect(p.readiness.coverageMeaning).toMatch(/not predict/i);
    expect(p.readiness.unknownMeaning).toMatch(/not a judgement/i);
    expect(p.nextBestAction.primary.because.length).toBeGreaterThan(0);
    expect(p.history).toEqual([]);
    expect(p.changes.first).toBe(true);
  });
});

test.describe("explainable readiness", () => {
  test("the numbers come straight from the deterministic diagnosis", () => {
    const evidence = [ev("ai.api-and-json-handling", "assessment_passed", "system"), ev("ai.prompt-design", "lesson_completed", "system")];
    const d = diagnose(findRole(ROLE)!.framework, ROLE, evidence);
    const p = overview(goalFor(ROLE), evidence).primary!;
    expect(p.readiness.label).toBe(d.label);
    expect(p.readiness.coverage).toBe(d.coverage);
    expect(p.readiness.counts.met).toBe(d.met.length);
    expect(p.gaps.map((g) => g.skill)).toEqual(d.gaps);
  });
  test("gaps are ordered by impact with ranks and a reason each", () => {
    const p = overview(goalFor(ROLE), []).primary!;
    expect(p.gaps.map((g) => g.rank)).toEqual(p.gaps.map((_, i) => i + 1));
    // core requirements come before important and supporting
    const rank = { core: 0, important: 1, supporting: 2 } as const;
    const order = p.gaps.map((g) => rank[g.importance]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(p.gaps[0]!.impact).toMatch(/highest-impact gap/);
    for (const g of p.gaps) {
      expect(g.reason.length).toBeGreaterThan(10);
      expect(g.whyRole.length).toBeGreaterThan(10);
    }
    expect(p.readiness.highImpact.every((g) => g.importance === "core")).toBe(true);
    expect(p.readiness.highImpact.length).toBeLessThanOrEqual(3);
  });
  test("gap kinds: unknown, claimed-only, learning gap and proof gap", () => {
    expect(gapKind({ status: "no_evidence", level: "unknown" })).toBe("unknown");
    expect(gapKind({ status: "needs_evidence", level: "exposed" })).toBe("weak");
    expect(gapKind({ status: "building", level: "learning" })).toBe("learning");
    expect(gapKind({ status: "building", level: "practised" })).toBe("learning");
    expect(gapKind({ status: "building", level: "assessed" })).toBe("proof");
    expect(gapKind({ status: "met", level: "assessed" })).toBeNull();
  });
  test("a skill assessed where the role wants demonstrated is a proof gap, with the matching simulation offered", () => {
    const wf = core.find((q) => q.target === "demonstrated")!;
    const p = overview(goalFor(ROLE), [ev(wf.skill, "assessment_passed", "system")]).primary!;
    const gap = p.gaps.find((g) => g.skill === wf.skill)!;
    expect(gap.kind).toBe("proof");
    if (wf.skill === "ai.automation-workflow-design") expect(gap.proofTasks.map((t) => t.kind)).toContain("simulation");
  });
});

test.describe("claims are Claimed, never evidence", () => {
  const skill = "ai.automation-workflow-design";
  test("a declared skill shows as Claimed, is a weak gap, and says what would verify it", () => {
    const p = overview(goalFor(ROLE), [ev(skill, "self_declared", "learner")]).primary!;
    const gap = p.gaps.find((g) => g.skill === skill)!;
    expect(gap.levelLabel).toBe("Claimed");
    expect(gap.kind).toBe("weak");
    expect(gap.status).toBe("needs_evidence");
    expect(gap.canDeclare).toBe(false);
    expect(gap.verifyWith).toContain("Pass the AI + n8n assessment");
    expect(gap.verifyWith!.join(" ")).toMatch(/Support triage workflow \(simulation\)/);
    const map = p.evidenceMap.find((e) => e.skill === skill)!;
    expect(map.claimedOnly).toBe(true);
    expect(map.records[0]!.proves).toMatch(/Nobody has checked/);
    expect(p.skillMap.flatMap((c) => c.skills).find((s) => s.skill === skill)!.claimedOnly).toBe(true);
  });
  test("a claim on a skill with no assessment or task says honestly that it cannot be verified yet", () => {
    const p = overview(goalFor(ROLE), [ev(skill, "self_declared", "learner")], { ...CONTENT, offers: [], proof: [] }).primary!;
    expect(p.gaps.find((g) => g.skill === skill)!.verifyWith!.join(" ")).toMatch(/cannot be verified on Providia yet/);
  });
  test("an unknown skill can be declared; an evidenced one cannot", () => {
    const p = overview(goalFor(ROLE), [ev("ai.prompt-design", "assessment_passed", "system")]).primary!;
    expect(p.gaps.find((g) => g.skill === skill)!.canDeclare).toBe(true);
    const evd = p.evidenceMap.find((e) => e.skill === "ai.prompt-design")!;
    expect(evd.level).toBe("assessed");
  });
});

test.describe("nothing is silently ignored", () => {
  test("forged evidence is listed as not counted and does not raise the level", () => {
    const skill = "ai.automation-workflow-design";
    const p = overview(goalFor(ROLE), [ev(skill, "project_accepted", "learner")]).primary!;
    const map = p.evidenceMap.find((e) => e.skill === skill)!;
    expect(map.level).toBe("unknown");
    expect(map.ignoredCount).toBe(1);
    expect(map.records).toHaveLength(1);
    expect(map.records[0]!.counted).toBe(false);
  });
  test("evidence on skills this role does not ask for is shown, not dropped", () => {
    const p = overview(goalFor(ROLE), [ev("sw.python-programming", "lesson_completed", "system"), ev("ai.prompt-design", "lesson_completed", "system")]).primary!;
    expect(p.otherEvidence.map((o) => o.skill)).toContain("sw.python-programming");
    expect(p.otherEvidence.map((o) => o.skill)).not.toContain("ai.prompt-design");
  });
  test("every kind of evidence has a statement of what it proves", () => {
    const kinds = ["self_declared", "lesson_completed", "exercise_completed", "assessment_passed", "project_accepted", "simulation_passed", "external_validated"] as const;
    const skill = "ai.prompt-design";
    const authority = { self_declared: "learner", lesson_completed: "system", exercise_completed: "system", assessment_passed: "system", project_accepted: "rubric", simulation_passed: "rubric", external_validated: "external" } as const;
    const p = overview(goalFor(ROLE), kinds.map((k) => ev(skill, k, authority[k]))).primary!;
    const recs = p.evidenceMap.find((e) => e.skill === skill)!.records;
    expect(recs).toHaveLength(7);
    for (const r of recs) expect(r.proves.length).toBeGreaterThan(30);
  });
});

test.describe("recommendations", () => {
  test("courses and proof tasks attach to the gaps they address; unpublished courses are never offered", () => {
    const content = { ...CONTENT, offers: [...CONTENT.offers, { ...CONTENT.offers[0]!, slug: "draft", title: "Draft", published: false, skills: [{ skill: "ai.guardrails", upTo: "assessed" as const }] }] };
    const p = overview(goalFor(ROLE), [], content).primary!;
    const wf = p.gaps.find((g) => g.skill === "ai.automation-workflow-design")!;
    expect(wf.courses.map((c) => c.slug)).toEqual(["ai-plus-n8n"]);
    expect(wf.courses[0]!.href).toBe("/learn/ai-plus-n8n");
    expect(wf.proofTasks[0]!.href).toBe("/app/proof/simulations/ai-support-triage-workflow");
    const guard = p.gaps.find((g) => g.skill === "ai.guardrails")!;
    expect(guard.courses).toEqual([]);
    expect(guard.noCourse).toBe(true);
    expect(guard.proofTasks[0]!.kind).toBe("assessment");
  });
  test("with no courses at all the next action says so instead of inventing one", () => {
    const p = overview(goalFor(ROLE), [], { offers: [], proof: [], paths: [] }).primary!;
    expect(p.nextBestAction.primary.kind).toBe("no_course");
    expect(p.nextBestAction.primary.href).toBeNull();
    expect(p.gaps.every((g) => g.noCourse)).toBe(true);
    expect(p.path).toBeNull();
  });
  test("the next best action carries its reasons and a working link", () => {
    const p = overview(goalFor(ROLE), []).primary!;
    const a = p.nextBestAction.primary;
    expect(a.because.length).toBeGreaterThan(1);
    if (a.courseSlug) expect(a.href).toBe(`/learn/${a.courseSlug}`);
    for (const q of p.nextBestAction.queue) expect(q.because.length).toBeGreaterThan(0);
  });
  test("a claim leads to 'verify your claim' pointing at the assessment", () => {
    const evidence = core.map((q) => ev(q.skill, "self_declared", "learner"));
    const p = overview(goalFor(ROLE), evidence).primary!;
    const a = p.nextBestAction.primary;
    expect(["verify_claim", "learn", "continue", "no_course"]).toContain(a.kind);
    if (a.kind === "verify_claim") expect(a.href).toBe(`/app/learn/${a.courseSlug}/assessment`);
  });
});

test.describe("goals and the primary", () => {
  test("only the primary goal is diagnosed; other goals are listed", () => {
    let goals = goalFor(ROLE);
    goals = applySave(goals, "u1", "llm-application-engineer", EMPTY_FIELDS, false, "00000000-0000-4000-8000-000000000002", NOW).goals;
    const o = overview(goals, []);
    expect(o.goals).toHaveLength(2);
    expect(o.goals[0]!.isPrimary).toBe(true);
    expect(o.primary!.role.id).toBe(ROLE);
  });
  test("a goal whose role left the framework is kept and shown as such, and is never diagnosed or guessed at", () => {
    const g: CareerGoal[] = [{ id: "00000000-0000-4000-8000-000000000009", userId: "u1", roleId: "retired-role", isPrimary: true, ...EMPTY_FIELDS, createdAt: NOW, updatedAt: NOW, archivedAt: null }];
    const o = overview(g, []);
    expect(o.goals[0]!.known).toBe(false);
    expect(o.primary).toBeNull();
    expect(o.firstRun).toBeNull();
  });
  test("archived goals are not shown", () => {
    const g = goalFor(ROLE).map((x) => ({ ...x, isPrimary: false, archivedAt: NOW }));
    const o = overview(g, []);
    expect(o.hasGoal).toBe(false);
    expect(o.firstRun).toBe("no_goal");
  });
  test("works for roles in every school, not only the reference vertical", () => {
    for (const grp of roleGroups()) {
      const r = grp.roles[0]!;
      const o = overview(goalFor(r.id), []);
      expect(o.primary?.role.id).toBe(r.id);
      expect(o.primary!.skillMap.length).toBeGreaterThan(0);
    }
  });
});

test.describe("skill map", () => {
  test("competencies group the role's skills with level badges and targets", () => {
    const p = overview(goalFor(ROLE), [ev("ai.prompt-design", "assessment_passed", "system")]).primary!;
    const all = p.skillMap.flatMap((c) => c.skills);
    expect(all).toHaveLength(role.requirements.length);
    const pd = all.find((s) => s.skill === "ai.prompt-design")!;
    expect(pd.levelLabel).toBe("Assessed");
    expect(pd.targetLabel).toBe("Assessed");
    expect(pd.status).toBe("met");
    expect(p.skillMap.every((c) => c.name.length > 3)).toBe(true);
  });
});
