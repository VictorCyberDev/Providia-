import { expect, test } from "@playwright/test";
import { handleChanges, handleDeclareSkill, handleGoalsGet, handleGoalsWrite, handleOverview } from "../../src/lib/career/api";
import { primaryProblems } from "../../src/lib/career/goals";
import { memoryCareer, type MemoryCareer } from "../../src/lib/career/memory-store";
import { fakeApi, req, ROLE } from "./career-app-fixture";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- response bodies are inspected loosely in tests
type Json = Record<string, any>;
const body = async (r: Response): Promise<Json> => (await r.json()) as Json;

async function setup() {
  const m = memoryCareer();
  const api = fakeApi(m);
  return { m, api };
}
const post = (api: ReturnType<typeof fakeApi>, user: string | null, payload: unknown, extra: Record<string, string> = {}) => handleGoalsWrite(req("POST", "/api/career/goals", user, payload, extra), api, "POST");
const patch = (api: ReturnType<typeof fakeApi>, user: string | null, payload: unknown) => handleGoalsWrite(req("PATCH", "/api/career/goals", user, payload), api, "PATCH");

test.describe("authentication and availability", () => {
  test("every endpoint is 401 without a session and never reads or writes", async () => {
    const { m, api } = await setup();
    const results = await Promise.all([
      handleOverview(req("GET", "/api/career/overview", null), api),
      handleChanges(req("GET", "/api/career/changes", null), api),
      handleGoalsGet(req("GET", "/api/career/goals", null), api),
      post(api, null, { roleId: ROLE }),
      patch(api, null, { goalId: A, geography: "x" }),
      handleDeclareSkill(req("POST", "/api/career/declare-skill", null, { skill: "ai.prompt-design" }), api),
    ]);
    expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(m.goals).toHaveLength(0);
    expect(m.evidence).toHaveLength(0);
  });
  test("responses are never cached", async () => {
    const { api } = await setup();
    const r = await handleOverview(req("GET", "/api/career/overview", A), api);
    expect(r.headers.get("cache-control")).toMatch(/no-store/);
  });
  test("without accounts configured the API says so (503) instead of pretending", async () => {
    const m = memoryCareer();
    const api = fakeApi(m, undefined, { unavailable: true });
    expect((await handleOverview(req("GET", "/api/career/overview", A), api)).status).toBe(503);
    expect((await post(api, A, { roleId: ROLE })).status).toBe(503);
  });
  test("a form post from a signed-out visitor is sent to sign in, not given JSON", async () => {
    const { api } = await setup();
    const form = new Request("http://localhost/api/career/goals", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "roleId=ai-automation-specialist" });
    const r = await handleGoalsWrite(form, api, "POST");
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toContain("/login?next=");
  });
  test("cross-site writes are refused", async () => {
    const { m, api } = await setup();
    const r = await post(api, A, { roleId: ROLE }, { origin: "https://evil.example", host: "localhost" });
    expect(r.status).toBe(403);
    const r2 = await handleDeclareSkill(req("POST", "/api/career/declare-skill", A, { skill: "ai.prompt-design" }, { "sec-fetch-site": "cross-site" }), api);
    expect(r2.status).toBe(403);
    expect(m.goals).toHaveLength(0);
    expect(m.evidence).toHaveLength(0);
  });
});

test.describe("goal writes", () => {
  test("choosing a role creates the first goal as primary and returns the learner's goals", async () => {
    const { m, api } = await setup();
    const r = await post(api, A, { roleId: ROLE, seniority: "junior", geography: "Lagos", horizonMonths: 9 });
    expect(r.status).toBe(200);
    const j = await body(r);
    expect(j.goals).toHaveLength(1);
    expect(j.goals[0]).toMatchObject({ roleId: ROLE, roleName: "AI Automation Specialist", isPrimary: true, seniority: "junior", geography: "Lagos", horizonMonths: 9, known: true });
    expect(j.primaryGoalId).toBe(j.goals[0].id);
    expect(m.goals[0]!.userId).toBe(A);
  });
  test("saving a goal also records a snapshot for the new primary goal", async () => {
    const { m, api } = await setup();
    await post(api, A, { roleId: ROLE });
    expect(m.snapshotsAll.filter((s) => s.userId === A)).toHaveLength(1);
  });
  test("update merges fields; make_primary and archive keep exactly one primary", async () => {
    const { m, api } = await setup();
    const first = await body(await post(api, A, { roleId: ROLE, geography: "Lagos", workStyle: "remote" }));
    const second = await body(await post(api, A, { roleId: "rag-engineer" }));
    const [g1, g2] = [first.goals[0].id as string, second.goals.find((g: Json) => g.roleId === "rag-engineer").id as string];
    const upd = await body(await patch(api, A, { goalId: g1, constraints: "evenings" }));
    const edited = upd.goals.find((g: Json) => g.id === g1);
    expect(edited).toMatchObject({ geography: "Lagos", workStyle: "remote", constraints: "evenings" });
    const swap = await body(await patch(api, A, { action: "make_primary", goalId: g2 }));
    expect(swap.primaryGoalId).toBe(g2);
    const arch = await body(await post(api, A, { action: "archive", goalId: g2 }));
    expect(arch.primaryGoalId).toBe(g1);
    expect(arch.goals).toHaveLength(1);
    expect(primaryProblems(m.goals)).toEqual([]);
  });
  test("invalid input is a 400 with reasons, and nothing is written", async () => {
    const { m, api } = await setup();
    for (const bad of [{ roleId: "astronaut" }, { roleId: ROLE, horizonMonths: 500 }, { roleId: ROLE, seniority: "god" }, {}, { roleId: ROLE, constraints: "x".repeat(501) }]) {
      const r = await post(api, A, bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect((await body(r)).problems.length).toBeGreaterThan(0);
    }
    expect(m.goals).toHaveLength(0);
  });
  test("a client cannot name the owner or force flags: such bodies are rejected", async () => {
    const { m, api } = await setup();
    for (const bad of [{ roleId: ROLE, userId: B }, { roleId: ROLE, user_id: B }, { roleId: ROLE, isPrimary: true }, { roleId: ROLE, archivedAt: null }]) {
      expect((await post(api, A, bad)).status).toBe(400);
    }
    expect(m.goals).toHaveLength(0);
  });
  test("oversized and malformed bodies are rejected without a crash", async () => {
    const { api } = await setup();
    const huge = new Request("http://localhost/api/career/goals", { method: "POST", headers: { "content-type": "application/json", "x-test-user": A }, body: JSON.stringify({ roleId: ROLE, constraints: "x".repeat(40_000) }) });
    expect((await handleGoalsWrite(huge, api, "POST")).status).toBe(400);
    const junk = new Request("http://localhost/api/career/goals", { method: "POST", headers: { "content-type": "application/json", "x-test-user": A }, body: "{not json" });
    expect((await handleGoalsWrite(junk, api, "POST")).status).toBe(400);
  });
  test("a form post works without JavaScript and redirects back to the page", async () => {
    const { m, api } = await setup();
    const form = new Request("http://localhost/api/career/goals", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-test-user": A }, body: "roleId=ai-automation-specialist&seniority=entry&geography=Accra&horizonMonths=12&workStyle=&constraints=&makePrimary=on" });
    const r = await handleGoalsWrite(form, api, "POST");
    expect(r.status).toBe(303);
    const returnPath = r.headers.get("location");
    expect(returnPath).toBe("/app/career");
    // As in a browser, resolve the root-relative 303 against the actual request origin.
    expect(new URL(returnPath!, form.url).origin).toBe(new URL(form.url).origin);
    expect(m.goals[0]).toMatchObject({ roleId: ROLE, seniority: "entry", geography: "Accra", horizonMonths: 12, workStyle: null, isPrimary: true });
  });
});

test.describe("IDOR: one learner cannot read or change another's goals, snapshots or evidence", () => {
  async function twoLearners() {
    const s = await setup();
    const a = await body(await post(s.api, A, { roleId: ROLE, geography: "Lagos" }));
    s.m.addEvidence(A, { skill: "ai.prompt-design", kind: "assessment_passed", authority: "system", sourceRef: "a" });
    await handleOverview(req("GET", "/api/career/overview", A), s.api);
    await post(s.api, B, { roleId: "rag-engineer" });
    return { ...s, aGoal: a.goals[0].id as string };
  }
  const snapshot = (m: MemoryCareer) => JSON.stringify(m.goals.filter((g) => g.userId === A));

  test("B listing goals sees only B's", async () => {
    const { api } = await twoLearners();
    const j = await body(await handleGoalsGet(req("GET", "/api/career/goals", B), api));
    expect(j.goals.map((g: Json) => g.roleId)).toEqual(["rag-engineer"]);
  });
  test("B cannot update, make primary or archive A's goal: 404, and A's goal is untouched", async () => {
    const { m, api, aGoal } = await twoLearners();
    const before = snapshot(m);
    expect((await patch(api, B, { goalId: aGoal, geography: "Hacked" })).status).toBe(404);
    expect((await patch(api, B, { action: "make_primary", goalId: aGoal })).status).toBe(404);
    expect((await patch(api, B, { action: "archive", goalId: aGoal })).status).toBe(404);
    expect((await post(api, B, { action: "archive", goalId: aGoal })).status).toBe(404);
    expect(snapshot(m)).toBe(before);
  });
  test("a nonexistent goal id and another learner's goal id are indistinguishable", async () => {
    const { api, aGoal } = await twoLearners();
    const other = await patch(api, B, { goalId: aGoal, geography: "x" });
    const none = await patch(api, B, { goalId: "99999999-9999-4999-8999-999999999999", geography: "x" });
    expect(other.status).toBe(none.status);
    expect(await body(other)).toEqual(await body(none));
  });
  test("B's overview and changes contain nothing of A's goals, evidence or history", async () => {
    const { api } = await twoLearners();
    const o = await body(await handleOverview(req("GET", "/api/career/overview", B), api));
    expect(JSON.stringify(o)).not.toMatch(/Lagos/);
    expect(o.primary.role.id).toBe("rag-engineer");
    const promptDesign = o.primary.evidenceMap.find((e: Json) => e.skill === "ai.prompt-design");
    expect(promptDesign?.records ?? []).toEqual([]);
    const ch = await body(await handleChanges(req("GET", "/api/career/changes", B), api));
    expect(ch.roleId).toBe("rag-engineer");
    expect(JSON.stringify(ch)).not.toMatch(/ai-automation-specialist/);
  });
  test("declaring a skill writes only to the caller's ledger", async () => {
    const { m, api } = await twoLearners();
    const r = await handleDeclareSkill(req("POST", "/api/career/declare-skill", B, { skill: "ai.guardrails" }), api);
    expect(r.status).toBe(200);
    expect(m.evidence.filter((e) => e.kind === "self_declared").map((e) => e.userId)).toEqual([B]);
  });
  test("snapshots written for B never reference A's goals", async () => {
    const { m } = await twoLearners();
    const aGoals = new Set(m.goals.filter((g) => g.userId === A).map((g) => g.id));
    for (const s of m.snapshotsAll.filter((x) => x.userId === B)) expect(aGoals.has(s.goalId)).toBe(false);
  });
});

test.describe("declare a skill", () => {
  const url = "/api/career/declare-skill";
  test("records a claim that is only ever 'Claimed' and says what would verify it", async () => {
    const { m, api } = await setup();
    await post(api, A, { roleId: ROLE });
    const r = await handleDeclareSkill(req("POST", url, A, { skill: "ai.automation-workflow-design" }), api);
    expect(r.status).toBe(200);
    const j = await body(r);
    expect(j).toMatchObject({ skill: "ai.automation-workflow-design", recorded: true, status: "claimed", level: "Claimed" });
    expect(j.note).toMatch(/reaches Claimed and no further/);
    expect(j.verifyWith).toContain("Pass the AI + n8n assessment");
    const e = m.evidence.find((x) => x.kind === "self_declared")!;
    expect(e).toMatchObject({ userId: A, authority: "learner", skill: "ai.automation-workflow-design" });
  });
  test("claiming again is idempotent", async () => {
    const { m, api } = await setup();
    await handleDeclareSkill(req("POST", url, A, { skill: "ai.guardrails" }), api);
    const second = await body(await handleDeclareSkill(req("POST", url, A, { skill: "ai.guardrails" }), api));
    expect(second.recorded).toBe(false);
    expect(m.evidence.filter((e) => e.kind === "self_declared")).toHaveLength(1);
  });
  test("a claim never lifts readiness above 'needs evidence'", async () => {
    const { api } = await setup();
    await post(api, A, { roleId: ROLE });
    await handleDeclareSkill(req("POST", url, A, { skill: "ai.automation-workflow-design" }), api);
    const o = await body(await handleOverview(req("GET", "/api/career/overview", A), api));
    const gap = o.primary.gaps.find((g: Json) => g.skill === "ai.automation-workflow-design");
    expect(gap.kind).toBe("weak");
    expect(gap.levelLabel).toBe("Claimed");
    expect(o.primary.readiness.counts.met).toBe(0);
  });
  test("unknown skills, extra keys and bad shapes are rejected", async () => {
    const { m, api } = await setup();
    for (const bad of [{ skill: "ai.not-a-skill" }, { skill: "Bad Skill" }, { skill: "" }, {}, { skill: "ai.guardrails", userId: B }, { skill: "ai.guardrails", level: "validated" }]) {
      expect((await handleDeclareSkill(req("POST", url, A, bad), api)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(m.evidence).toHaveLength(0);
  });
  test("the declare route cannot be used to record any other kind of evidence", async () => {
    const { m, api } = await setup();
    await handleDeclareSkill(req("POST", url, A, { skill: "ai.guardrails", kind: "assessment_passed", authority: "system" }), api);
    expect(m.evidence.filter((e) => e.kind !== "self_declared")).toEqual([]);
  });
});

test.describe("overview and changes payloads", () => {
  test("a learner with no goal gets first-run state and, on request, the role catalogue", async () => {
    const { api } = await setup();
    const j = await body(await handleOverview(req("GET", "/api/career/overview?roles=1", A), api));
    expect(j.firstRun).toBe("no_goal");
    expect(j.primary).toBeNull();
    expect(j.roles.map((g: Json) => g.vertical)).toEqual(["ai", "sw", "lead", "career"]);
    expect(j.live).toBeUndefined();
    expect(j.copy.readiness).toMatch(/not a hiring probability/i);
  });
  test("the overview for a goal carries every section the page shows", async () => {
    const { api } = await setup();
    await post(api, A, { roleId: ROLE });
    const j = await body(await handleOverview(req("GET", "/api/career/overview", A), api));
    for (const k of ["readiness", "skillMap", "evidenceMap", "gaps", "nextBestAction", "path", "opportunities", "changes", "history", "framework"]) expect(j.primary, k).toHaveProperty(k);
    expect(j.primary.opportunities.basis).toBe("Related by field");
    expect(j.primary.path.id).toBe("ai-automation");
  });
  test("changes reports the stored timeline and the delta", async () => {
    const { m, api } = await setup();
    await post(api, A, { roleId: ROLE });
    m.clock.now = "2026-10-25T11:00:00.000Z";
    m.addEvidence(A, { skill: "ai.prompt-design", kind: "assessment_passed", authority: "system", sourceRef: "a" });
    const ch = await body(await handleChanges(req("GET", "/api/career/changes", A), api));
    expect(ch.history).toHaveLength(2);
    expect(ch.delta.skillsUp.map((s: Json) => s.skill)).toContain("ai.prompt-design");
  });
  test("a failing backend returns a generic 500 that leaks nothing", async () => {
    const { m, api } = await setup();
    await post(api, A, { roleId: ROLE });
    api.career.evidence = async () => {
      throw new Error("secret connection string postgres://user:pass@host");
    };
    const r = await handleOverview(req("GET", "/api/career/overview", A), api);
    expect(r.status).toBe(500);
    expect(JSON.stringify(await body(r))).not.toMatch(/postgres|secret|pass/);
    expect(m.goals).toHaveLength(1);
  });
});
