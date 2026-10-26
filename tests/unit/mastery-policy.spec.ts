import { expect, test } from "@playwright/test";
import { decide, sanitizeScores, type PolicyInput } from "../../src/domain/mastery/policy";
import { rubricSchema, runChecks, resolvePath, isSafeHttpsUrl, type CheckResult, type Rubric } from "../../src/domain/mastery/rubric";
import { evidenceStates, statesForSkill } from "../../src/domain/mastery/states";
import type { EvidenceRecord } from "../../src/domain/career/types";

const rubric: Rubric = rubricSchema.parse({
  id: "r", version: "1.0.0", judgedMean: 0.7,
  checks: [
    { id: "sec", kind: "sections", label: "sections", path: "doc", sections: ["Plan", "Risks"] },
    { id: "ans", kind: "numeric_close", label: "answer", path: "n", expected: 42, tolerance: 0.5, independent: true },
  ],
  judged: [
    { id: "a", label: "A", descriptor: "A strong answer shows a.", minScore: 0.6 },
    { id: "b", label: "B", descriptor: "A strong answer shows b.", minScore: 0.6 },
  ],
});
const noIndependent: Rubric = rubricSchema.parse({ ...rubric, checks: [rubric.checks[0]] });
const noJudged: Rubric = rubricSchema.parse({ ...rubric, judged: [] });

const pass = (id: string, independent = false): CheckResult => ({ id, label: id, required: true, independent, weight: 1, passed: true, detail: "" });
const fail = (id: string, independent = false): CheckResult => ({ ...pass(id, independent), passed: false });
const base = (over: Partial<PolicyInput> = {}): PolicyInput => ({ rubric, submitterId: "learner", checks: [pass("sec"), pass("ans", true)], aiProposal: { a: 0.9, b: 0.8 }, ...over });

test.describe("rubric checks", () => {
  test("schema refuses an independent check that only measures effort, or an optional independent check", () => {
    expect(() => rubricSchema.parse({ ...rubric, checks: [{ id: "x", kind: "min_words", label: "w", path: "d", min: 10, independent: true }] })).toThrow();
    expect(() => rubricSchema.parse({ ...rubric, checks: [{ id: "x", kind: "numeric_close", label: "w", path: "d", expected: 1, tolerance: 0, independent: true, required: false }] })).toThrow();
    expect(() => rubricSchema.parse({ ...rubric, checks: [rubric.checks[0], rubric.checks[0]] })).toThrow();
  });

  test("checks tolerate any shape of untrusted content and never throw", () => {
    for (const content of [null, undefined, 5, "x", [], { doc: 5, n: "abc" }, { doc: { nested: true } }, JSON.parse('{"__proto__":{"doc":"## Plan\\n## Risks"}}')]) {
      const r = runChecks(rubric, content);
      expect(r.every((c) => !c.passed)).toBe(true);
    }
  });

  test("path resolution ignores prototype keys and expands wildcards", () => {
    expect(resolvePath({ a: 1 }, "__proto__.x")).toEqual([]);
    expect(resolvePath({}, "constructor.name")).toEqual([]);
    expect(resolvePath({ nodes: [{ id: 1 }, { id: 2 }] }, "nodes[*].id")).toEqual([1, 2]);
  });

  test("sections, json_assert, cases, ratio and links checks", () => {
    const r: Rubric = rubricSchema.parse({
      id: "x", version: "1.0.0",
      checks: [
        { id: "sec", kind: "sections", label: "s", path: "d", sections: ["Plan", "Open questions"] },
        { id: "js", kind: "json_assert", label: "j", path: "j", assertions: [{ path: "nodes[*].type", op: "any_eq", value: "human" }, { path: "n", op: "gte", value: 3 }] },
        { id: "cs", kind: "cases", label: "c", path: "c", expected: { a: "x", b: "y", c: "z", d: "w" }, minCorrect: 0.75 },
        { id: "rt", kind: "ratio_consistent", label: "r", path: "r", minTotal: 20, tolerance: 0.01 },
        { id: "ln", kind: "links", label: "l", path: "links", min: 1 },
      ],
    });
    const good = { d: "# Plan\n\n### Open questions ###\n", j: '{"nodes":[{"type":"human"}],"n":3}', c: { a: "x", b: "y", c: "z", d: "no" }, r: '{"correct":17,"total":20,"reported":0.85}', links: ["https://github.com/a/b"] };
    expect(runChecks(r, good).every((c) => c.passed)).toBe(true);
    expect(runChecks(r, { ...good, d: "Plan only" }).find((c) => c.id === "sec")!.passed).toBe(false);
    expect(runChecks(r, { ...good, j: "{not json" }).find((c) => c.id === "js")!.passed).toBe(false);
    expect(runChecks(r, { ...good, j: '{"nodes":[{"type":"ai"}],"n":3}' }).find((c) => c.id === "js")!.passed).toBe(false);
    expect(runChecks(r, { ...good, c: { a: "x", b: "y" } }).find((c) => c.id === "cs")!.passed).toBe(false);
    // reported rate must match the counts, total must be large enough, correct cannot exceed total
    expect(runChecks(r, { ...good, r: '{"correct":17,"total":20,"reported":0.95}' }).find((c) => c.id === "rt")!.passed).toBe(false);
    expect(runChecks(r, { ...good, r: '{"correct":9,"total":10,"reported":0.9}' }).find((c) => c.id === "rt")!.passed).toBe(false);
    expect(runChecks(r, { ...good, r: '{"correct":25,"total":20,"reported":1.25}' }).find((c) => c.id === "rt")!.passed).toBe(false);
  });

  test("links must be public https without credentials or private hosts", () => {
    expect(isSafeHttpsUrl("https://github.com/a/b")).toBe(true);
    for (const bad of ["http://github.com/a", "https://user:pw@github.com", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.1/", "javascript:alert(1)", "https://intranet.internal/x", "https://nodot/x", "ftp://x.org/f", "https://[::1]/"]) expect(isSafeHttpsUrl(bad), bad).toBe(false);
  });

  test("model scores are filtered to known criteria and clamped to [0,1]", () => {
    expect(sanitizeScores(rubric, { a: 7, b: -3, zzz: 1 })).toEqual({ a: 1, b: 0 });
    expect(sanitizeScores(rubric, { a: Number.NaN, b: "0.9" as never })).toEqual({});
    expect(sanitizeScores(rubric, null)).toEqual({});
    expect(sanitizeScores(rubric, [1, 2])).toEqual({});
  });
});

test.describe("acceptance policy", () => {
  test("hard checks + strong proposal + independent artifact check => accepted with rubric authority", () => {
    expect(decide(base())).toMatchObject({ outcome: "accepted", authority: "rubric", hardPassed: true, independentPassed: true });
  });

  test("an AI proposal alone never accepts: without an independent artifact check the outcome is pending_review", () => {
    expect(decide(base({ rubric: noIndependent, checks: [pass("sec")] }))).toMatchObject({ outcome: "pending_review", authority: null });
    // an independent check exists but failed: it is a hard failure, so the learner revises
    expect(decide(base({ checks: [pass("sec"), fail("ans", true)] }))).toMatchObject({ outcome: "needs_revision", authority: null });
  });

  test("a missing, empty or unusable evaluator proposal routes to a human, never to a pass", () => {
    for (const aiProposal of [undefined, null, {}, { zzz: 1 }, { a: Number.NaN }]) expect(decide(base({ aiProposal: aiProposal as never })).outcome).toBe("pending_review");
  });

  test("failed hard checks can never be accepted, whatever the model or reviewer says", () => {
    const checks = [fail("sec"), pass("ans", true)];
    expect(decide(base({ checks, aiProposal: { a: 1, b: 1 } })).outcome).toBe("needs_revision");
    expect(decide(base({ checks, reviewer: { reviewerId: "admin", decision: "approve", scores: { a: 1, b: 1 } } })).outcome).toBe("needs_revision");
  });

  test("proposed scores below a criterion minimum or the mean block acceptance; a criterion not scored counts as zero", () => {
    expect(decide(base({ aiProposal: { a: 0.95, b: 0.5 } })).outcome).toBe("needs_revision");
    expect(decide(base({ aiProposal: { a: 0.65, b: 0.65 } })).outcome).toBe("needs_revision"); // mean 0.65 < 0.7
    expect(decide(base({ aiProposal: { a: 1 } })).outcome).toBe("needs_revision");
    expect(decide(base({ aiProposal: { a: 0.7, b: 0.7 } })).outcome).toBe("accepted");
  });

  test("out-of-range model output is clamped, not trusted: 99 counts as 1 and negative as 0", () => {
    expect(decide(base({ aiProposal: { a: 99, b: 99 } })).outcome).toBe("accepted");
    expect(decide(base({ aiProposal: { a: 99, b: -99 } })).outcome).toBe("needs_revision");
  });

  test("a learner asking for a human review routes a shortfall to a person; it never raises a score", () => {
    const low = base({ aiProposal: { a: 0.2, b: 0.2 }, reviewRequested: true });
    expect(decide(low)).toMatchObject({ outcome: "pending_review", authority: null });
    expect(decide({ ...low, checks: [fail("sec"), pass("ans", true)] }).outcome).toBe("needs_revision");
  });

  test("reviewer approval accepts with reviewer authority, even for a reviewer-only rubric", () => {
    const r = decide(base({ rubric: noIndependent, checks: [pass("sec")], aiProposal: null, reviewer: { reviewerId: "admin", decision: "approve", scores: { a: 0.8, b: 0.9 } } }));
    expect(r).toMatchObject({ outcome: "accepted", authority: "reviewer" });
  });

  test("a learner can never approve their own work: the verdict is ignored", () => {
    const r = decide(base({ rubric: noIndependent, checks: [pass("sec")], aiProposal: null, reviewer: { reviewerId: "learner", decision: "approve", scores: { a: 1, b: 1 } } }));
    expect(r.outcome).toBe("pending_review");
    expect(r.authority).toBeNull();
    expect(r.reasons.join(" ")).toMatch(/cannot review their own work/);
  });

  test("a reviewer cannot override the rubric: scores under the minimum mean revision", () => {
    expect(decide(base({ reviewer: { reviewerId: "admin", decision: "approve", scores: { a: 0.9, b: 0.3 } } })).outcome).toBe("needs_revision");
    expect(decide(base({ reviewer: { reviewerId: "admin", decision: "approve", scores: {} } })).outcome).toBe("needs_revision");
  });

  test("reviewer revise and reject are honoured, and the reviewer verdict overrides the AI proposal", () => {
    expect(decide(base({ reviewer: { reviewerId: "admin", decision: "revise", scores: {} } })).outcome).toBe("needs_revision");
    expect(decide(base({ reviewer: { reviewerId: "admin", decision: "reject", scores: {} } })).outcome).toBe("rejected");
    expect(decide(base({ aiProposal: { a: 1, b: 1 }, reviewer: { reviewerId: "admin", decision: "reject", scores: {} } })).outcome).toBe("rejected");
  });

  test("a rubric with no judged criteria still needs the independent signal", () => {
    expect(decide(base({ rubric: noJudged, aiProposal: null })).outcome).toBe("accepted");
    const noBoth: Rubric = rubricSchema.parse({ ...noJudged, checks: [noJudged.checks[0]] });
    expect(decide(base({ rubric: noBoth, aiProposal: null, checks: [pass("sec")] })).outcome).toBe("pending_review");
  });

  test("no checks at all is never a pass", () => {
    expect(decide(base({ checks: [] })).outcome).toBe("needs_revision");
    const optional = [{ ...pass("x", false), required: false }];
    expect(decide(base({ checks: optional, reviewer: { reviewerId: "admin", decision: "approve", scores: { a: 1, b: 1 } } })).outcome).toBe("needs_revision");
  });

  test("the decision is a pure function of its inputs", () => {
    const a = decide(base());
    const b = decide(base());
    expect(a).toEqual(b);
  });
});

const rec = (kind: EvidenceRecord["kind"], authority: EvidenceRecord["authority"], skill = "ai.x"): EvidenceRecord => ({ id: `${kind}-${skill}`, skill, kind, authority, at: "2026-10-01T00:00:00Z" });

test.describe("evidence states", () => {
  test("states are a set, never collapsed into a single yes/no, and each needs its own evidence", () => {
    const s = statesForSkill([rec("lesson_completed", "system"), rec("assessment_passed", "system"), rec("self_declared", "learner")], "ai.x");
    expect(s.states).toEqual(["self-declared", "course-completed", "assessed"]);
    expect(s.strongest).toBe("assessed");
  });

  test("course completion is not assessment, a project is not a simulation, and nothing implies independent validation", () => {
    expect(statesForSkill([rec("lesson_completed", "system"), rec("exercise_completed", "system")], "ai.x").states).toEqual(["course-completed"]);
    expect(statesForSkill([rec("project_accepted", "reviewer")], "ai.x").states).toEqual(["project-demonstrated"]);
    expect(statesForSkill([rec("simulation_passed", "rubric")], "ai.x").states).toEqual(["simulation-demonstrated"]);
    expect(statesForSkill([rec("simulation_passed", "rubric"), rec("project_accepted", "rubric")], "ai.x").states).not.toContain("independently-validated");
    expect(statesForSkill([rec("external_validated", "external")], "ai.x").states).toEqual(["independently-validated"]);
  });

  test("invalid records (wrong authority for the kind) establish nothing and no evidence is unknown, not false", () => {
    expect(statesForSkill([rec("project_accepted", "learner"), rec("assessment_passed", "learner")], "ai.x")).toEqual({ skill: "ai.x", states: [], strongest: null });
    expect(evidenceStates([])).toEqual([]);
  });

  test("states are grouped per skill", () => {
    const all = evidenceStates([rec("assessment_passed", "system", "ai.a"), rec("project_accepted", "rubric", "ai.b")]);
    expect(all.map((x) => [x.skill, x.strongest])).toEqual([["ai.a", "assessed"], ["ai.b", "project-demonstrated"]]);
  });
});
