import { expect, test } from "@playwright/test";
import { applyArchive, applySave, applySetPrimary, EMPTY_FIELDS, GoalError, mergeFields, parseGoalWrite, primaryOf, primaryProblems, type CareerGoal } from "../../src/lib/career/goals";

const NOW = "2026-10-25T10:00:00.000Z";
const later = (n: number) => `2026-10-25T10:${String(n).padStart(2, "0")}:00.000Z`;
let seq = 0;
const nid = () => `g${++seq}`;
const ROLES = ["ai-automation-specialist", "llm-application-engineer", "rag-engineer", "ai-agent-engineer", "team-lead"];

test.describe("goal input validation", () => {
  test("a valid save is accepted and normalised; blanks become null", () => {
    const r = parseGoalWrite({ roleId: "ai-automation-specialist", seniority: "entry", geography: "  Lagos, Nigeria ", horizonMonths: "12", workStyle: "", constraints: "evenings only", makePrimary: "on" }, "POST");
    expect(r.ok).toBe(true);
    if (r.ok && r.value.action === "save") {
      expect(r.value).toMatchObject({ roleId: "ai-automation-specialist", seniority: "entry", geography: "Lagos, Nigeria", horizonMonths: 12, workStyle: null, constraints: "evenings only", makePrimary: true });
    }
  });
  test("minimal save: only the role", () => {
    const r = parseGoalWrite({ roleId: "rag-engineer" }, "POST");
    expect(r.ok && r.value.action === "save" && r.value.seniority === null && r.value.makePrimary === false).toBe(true);
  });
  test("unknown role, bad enum, out-of-range horizon and over-long text are rejected", () => {
    expect(parseGoalWrite({ roleId: "astronaut" }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", seniority: "wizard" }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", horizonMonths: 0 }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", horizonMonths: 121 }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", horizonMonths: "soon" }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", geography: "x".repeat(81) }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", workStyle: "x".repeat(201) }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ roleId: "rag-engineer", constraints: "x".repeat(501) }, "POST").ok).toBe(false);
  });
  test("mass assignment: a user id, primary flag, archive time or unknown key is rejected, not ignored", () => {
    for (const extra of [{ userId: "someone-else" }, { user_id: "someone-else" }, { isPrimary: true }, { archivedAt: "2026-01-01" }, { id: "x" }, { role: "ai-automation-specialist" }]) {
      expect(parseGoalWrite({ roleId: "rag-engineer", ...extra }, "POST").ok, JSON.stringify(extra)).toBe(false);
    }
    expect(parseGoalWrite({ goalId: "11111111-1111-4111-8111-111111111111", userId: "x" }, "PATCH").ok).toBe(false);
  });
  test("PATCH defaults to update and needs a uuid goal id; make_primary and archive carry only the id", () => {
    expect(parseGoalWrite({ goalId: "not-a-uuid", geography: "Accra" }, "PATCH").ok).toBe(false);
    const u = parseGoalWrite({ goalId: "11111111-1111-4111-8111-111111111111", geography: "Accra" }, "PATCH");
    expect(u.ok && u.value.action).toBe("update");
    expect(parseGoalWrite({ action: "make_primary", goalId: "11111111-1111-4111-8111-111111111111" }, "POST").ok).toBe(true);
    expect(parseGoalWrite({ action: "archive", goalId: "11111111-1111-4111-8111-111111111111", geography: "x" }, "POST").ok).toBe(false);
    expect(parseGoalWrite({ action: "delete", goalId: "11111111-1111-4111-8111-111111111111" }, "POST").ok).toBe(false);
  });
  test("update distinguishes 'not provided' (keep) from 'blank' (clear)", () => {
    const base = { ...EMPTY_FIELDS, geography: "Lagos", workStyle: "remote" };
    const keep = parseGoalWrite({ goalId: "11111111-1111-4111-8111-111111111111", constraints: "none" }, "PATCH");
    const clear = parseGoalWrite({ goalId: "11111111-1111-4111-8111-111111111111", geography: "" }, "PATCH");
    expect(keep.ok && clear.ok).toBe(true);
    if (keep.ok && keep.value.action === "update") expect(mergeFields(base, { constraints: keep.value.constraints })).toMatchObject({ geography: "Lagos", workStyle: "remote", constraints: "none" });
    if (clear.ok && clear.value.action === "update") expect(mergeFields(base, { geography: clear.value.geography })).toMatchObject({ geography: null, workStyle: "remote" });
  });
  test("a non-object body is a validation failure", () => {
    expect(parseGoalWrite(null, "POST").ok).toBe(false);
    expect(parseGoalWrite([1], "POST").ok).toBe(false);
    expect(parseGoalWrite("x", "PATCH").ok).toBe(false);
  });
});

test.describe("exactly one primary active goal", () => {
  test("the first goal becomes primary; the second does not", () => {
    let goals: CareerGoal[] = [];
    goals = applySave(goals, "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), NOW).goals;
    expect(primaryOf(goals)?.roleId).toBe(ROLES[0]);
    goals = applySave(goals, "u1", ROLES[1]!, EMPTY_FIELDS, false, nid(), later(1)).goals;
    expect(primaryOf(goals)?.roleId).toBe(ROLES[0]);
    expect(primaryProblems(goals)).toEqual([]);
  });
  test("making a goal primary demotes the old one in the same step", () => {
    let goals: CareerGoal[] = [];
    const a = applySave(goals, "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), NOW);
    const b = applySave(a.goals, "u1", ROLES[1]!, EMPTY_FIELDS, false, nid(), later(1));
    goals = applySetPrimary(b.goals, "u1", b.id, later(2));
    expect(goals.filter((g) => g.isPrimary).map((g) => g.id)).toEqual([b.id]);
  });
  test("saving the same role updates the existing goal instead of duplicating it", () => {
    const a = applySave([], "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), NOW);
    const b = applySave(a.goals, "u1", ROLES[0]!, { ...EMPTY_FIELDS, geography: "Kigali" }, false, nid(), later(1));
    expect(b.id).toBe(a.id);
    expect(b.goals).toHaveLength(1);
    expect(b.goals[0]!.geography).toBe("Kigali");
  });
  test("archiving the primary promotes the most recently updated remaining goal; archiving the last leaves none", () => {
    let goals: CareerGoal[] = [];
    const a = applySave(goals, "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), NOW);
    const b = applySave(a.goals, "u1", ROLES[1]!, EMPTY_FIELDS, false, nid(), later(1));
    const c = applySave(b.goals, "u1", ROLES[2]!, EMPTY_FIELDS, false, nid(), later(2));
    goals = applyArchive(c.goals, "u1", a.id, later(3));
    expect(primaryOf(goals)?.id).toBe(c.id);
    expect(primaryProblems(goals)).toEqual([]);
    goals = applyArchive(applyArchive(goals, "u1", c.id, later(4)), "u1", b.id, later(5));
    expect(primaryOf(goals)).toBeNull();
    expect(primaryProblems(goals)).toEqual([]);
  });
  test("an archived goal can be chosen again as a fresh active goal and never stays primary", () => {
    const a = applySave([], "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), NOW);
    const arch = applyArchive(a.goals, "u1", a.id, later(1));
    expect(() => applySetPrimary(arch, "u1", a.id, later(2))).toThrow(GoalError);
    const again = applySave(arch, "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), later(3));
    expect(again.id).not.toBe(a.id);
    expect(primaryOf(again.goals)?.id).toBe(again.id);
    expect(primaryProblems(again.goals)).toEqual([]);
  });
  test("one learner's operations never touch another learner's goals", () => {
    const a = applySave([], "u1", ROLES[0]!, EMPTY_FIELDS, false, nid(), NOW);
    const both = applySave(a.goals, "u2", ROLES[0]!, EMPTY_FIELDS, false, nid(), later(1));
    expect(both.goals.filter((g) => g.isPrimary)).toHaveLength(2);
    expect(() => applyArchive(both.goals, "u2", a.id, later(2))).toThrow(GoalError);
    expect(() => applySetPrimary(both.goals, "u2", a.id, later(2))).toThrow(GoalError);
    const after = applySave(both.goals, "u2", ROLES[1]!, EMPTY_FIELDS, true, nid(), later(3)).goals;
    expect(after.find((g) => g.id === a.id)!.isPrimary).toBe(true);
    expect(primaryProblems(after)).toEqual([]);
  });
  test("the invariant holds over 400 pseudo-random operation sequences", () => {
    let state = 12345;
    const rnd = (n: number) => ((state = (state * 1103515245 + 12345) & 0x7fffffff), state % n);
    for (let run = 0; run < 400; run++) {
      let goals: CareerGoal[] = [];
      for (let step = 0; step < 14; step++) {
        const user = rnd(2) ? "u1" : "u2";
        const t = later(step % 60);
        const mineActive = goals.filter((g) => g.userId === user && g.archivedAt === null);
        const op = rnd(4);
        try {
          if (op === 0 || !mineActive.length) goals = applySave(goals, user, ROLES[rnd(ROLES.length)]!, EMPTY_FIELDS, rnd(2) === 1, nid(), t).goals;
          else if (op === 1) goals = applySetPrimary(goals, user, mineActive[rnd(mineActive.length)]!.id, t);
          else if (op === 2) goals = applyArchive(goals, user, mineActive[rnd(mineActive.length)]!.id, t);
          else goals = applySave(goals, user, mineActive[rnd(mineActive.length)]!.roleId, { ...EMPTY_FIELDS, geography: `g${step}` }, false, nid(), t).goals;
        } catch (e) {
          expect(e).toBeInstanceOf(GoalError);
        }
        expect(primaryProblems(goals), `run ${run} step ${step}`).toEqual([]);
      }
    }
  });
});
