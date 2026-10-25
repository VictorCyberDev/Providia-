import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  ACTIVATION_MIN_AGE_HOURS, ACTIVATION_MIN_BEHAVIOURS, BEHAVIOURS, evaluateActivation, evaluateOutcomes, FUNNEL_KINDS, observedBehaviours, OUTCOMES, rewardDue, type ActivationFacts,
} from "../../src/domain/partners/activation";

const sql = readFileSync("supabase/migrations/0075_referral_attribution.sql", "utf8");
const T0 = new Date("2026-03-01T10:00:00Z");
const hours = (n: number) => new Date(T0.getTime() + n * 3_600_000);

const facts = (o: Partial<ActivationFacts> = {}): ActivationFacts => ({
  emailConfirmed: true, profileCompleted: true, savedOpportunities: 1, coursesEnrolled: 0, applications: [], signedUpAt: T0, now: hours(30), status: "pending", ...o,
});

test.describe("referral definitions: activation, meaningful behaviour, outcome", () => {
  test("the vocabulary in the domain equals the SQL check constraint (they cannot drift apart)", () => {
    for (const b of BEHAVIOURS) expect(sql, b).toContain(`'${b}'`);
    for (const o of OUTCOMES) expect(sql, o).toContain(`'${o}'`);
    for (const k of FUNNEL_KINDS) expect(sql, k).toContain(`'${k}'`);
    const behaviourList = /kind = 'behaviour' and detail in \(([^)]*)\)/.exec(sql)![1]!.match(/'([a-z_]+)'/g)!.map((x) => x.replaceAll("'", ""));
    expect(behaviourList.sort()).toEqual([...BEHAVIOURS].sort());
    const outcomeList = /kind = 'outcome' and detail in \(([^)]*)\)/.exec(sql)![1]!.match(/'([a-z_]+)'/g)!.map((x) => x.replaceAll("'", ""));
    expect(outcomeList.sort()).toEqual([...OUTCOMES].sort());
    expect(sql).toContain("cardinality(v_behaviours) >= 2");
    expect(ACTIVATION_MIN_BEHAVIOURS).toBe(2);
    expect(sql).toMatch(/'referral_min_activation_age_hours', '24'/);
    expect(ACTIVATION_MIN_AGE_HOURS).toBe(24);
  });

  test("behaviours are read from the member's own state, each counted once", () => {
    expect(observedBehaviours({ profileCompleted: false, savedOpportunities: 0, coursesEnrolled: 0, applications: [] })).toEqual([]);
    expect(observedBehaviours({ profileCompleted: true, savedOpportunities: 5, coursesEnrolled: 3, applications: [{ status: "submitted" }, { status: "in-progress" }] })).toEqual(["profile_completed", "saved_opportunity", "application_started", "learning_started"]);
    // a saved-only application is not "started"
    expect(observedBehaviours({ profileCompleted: false, savedOpportunities: 0, coursesEnrolled: 0, applications: [{ status: "saved" }] })).toEqual([]);
  });

  test("activation needs a confirmed email, two behaviours and 24 hours", () => {
    expect(evaluateActivation(facts()).activate).toBe(true);
    expect(evaluateActivation(facts({ emailConfirmed: false })).blockedBy).toEqual(["email_unconfirmed"]);
    expect(evaluateActivation(facts({ savedOpportunities: 0 })).blockedBy).toEqual(["too_few_behaviours"]);
    expect(evaluateActivation(facts({ now: hours(23) })).blockedBy).toEqual(["too_young"]);
    expect(evaluateActivation(facts({ now: hours(24) })).activate).toBe(true);
    expect(evaluateActivation(facts({ emailConfirmed: false, savedOpportunities: 0, now: hours(1) })).blockedBy).toEqual(["email_unconfirmed", "too_few_behaviours", "too_young"]);
  });

  test("a confirmed email alone is never an activation, whatever the age", () => {
    const d = evaluateActivation(facts({ profileCompleted: false, savedOpportunities: 0, now: hours(24 * 365) }));
    expect(d.activate).toBe(false);
    expect(d.blockedBy).toContain("too_few_behaviours");
  });

  test("held, rejected and already activated accounts do not activate (again)", () => {
    for (const status of ["held", "rejected", "activated"] as const) expect(evaluateActivation(facts({ status })).blockedBy).toContain("not_pending");
  });

  test("outcomes: activated accounts only, and only with the member's own consent; no consent means nothing recorded, not zero", () => {
    const base = { status: "activated" as const, consentAnonymousImprovement: true, applications: [{ status: "submitted" }], completedCourses: 1 };
    expect(evaluateOutcomes(base)).toEqual(["application_submitted", "course_completed"]);
    expect(evaluateOutcomes({ ...base, consentAnonymousImprovement: false })).toEqual([]);
    expect(evaluateOutcomes({ ...base, status: "pending" })).toEqual([]);
    expect(evaluateOutcomes({ ...base, status: "held" })).toEqual([]);
    expect(evaluateOutcomes({ ...base, applications: [{ status: "in-progress" }], completedCourses: 0 })).toEqual([]);
    expect(evaluateOutcomes({ ...base, applications: [{ status: "decision" }], completedCourses: 0 })).toEqual(["application_submitted"]);
  });

  test("rewards are due only from the ACTIVATED count reaching the private goal, once", () => {
    expect(rewardDue(199, 200, false)).toBe(false);
    expect(rewardDue(200, 200, false)).toBe(true);
    expect(rewardDue(250, 200, false)).toBe(true);
    expect(rewardDue(250, 200, true)).toBe(false);
    expect(rewardDue(5, null, false)).toBe(false);
    expect(rewardDue(0, 0, false)).toBe(false);
  });

  test("SQL: confirm_referral no longer rewards, and the reward is granted only inside the activation path", () => {
    const confirm = /create or replace function public\.confirm_referral[\s\S]*?end \$\$;/.exec(sql)![0];
    expect(confirm).not.toMatch(/update public\.profiles|update profiles|plan = 'plus'|referral_reward_check/);
    const code = sql.replace(/--[^\n]*/g, "");
    expect([...code.matchAll(/(?::=|perform|select)\s+public\.referral_reward_check\(/g)].length).toBe(1); // a single caller: inside referral_evaluate
    const evaluate = /create or replace function public\.referral_evaluate[\s\S]*?end \$\$;/.exec(sql)![0];
    expect(evaluate).toMatch(/v_rewarded := public\.referral_reward_check\(a\.referrer_id\)/);
    expect(evaluate.indexOf("referral_reward_check")).toBeGreaterThan(evaluate.indexOf("set status = 'activated'"));
    const plusWrites = [...sql.matchAll(/set plan = 'plus'/g)].length;
    expect(plusWrites).toBe(1);
    expect(sql).toMatch(/insert into public\.referral_rewards[\s\S]*on conflict do nothing/);
  });
});
