import { expect, test } from "@playwright/test";
import { completeStep, DAILY_PLAN, nextStep, remainingSteps, runKey, type RunCheckpoint } from "../../src/domain/growth/checkpoint";
import { handleGrowthRequest } from "../../src/lib/growth/handler";
import type { GrowthRpc } from "../../src/lib/growth/db";

test.describe("growth: resumable runs", () => {
  const fresh = (): RunCheckpoint => ({ plan: [...DAILY_PLAN], stepsDone: [], status: "running" });

  test("next step follows plan order and survives a restart anywhere", () => {
    let run = fresh();
    expect(nextStep(run)).toBe("read_state");
    run = completeStep(run, "read_state");
    run = completeStep(run, "sense");
    // the process dies here; a new process only has the stored checkpoint
    const resumed: RunCheckpoint = JSON.parse(JSON.stringify(run));
    expect(nextStep(resumed)).toBe("score");
    expect(remainingSteps(resumed)).toEqual(["score", "decide", "create", "distribute", "learn"]);
  });

  test("steps completed out of order do not skip the earlier unfinished step", () => {
    const run = completeStep(fresh(), "decide");
    expect(nextStep(run)).toBe("read_state");
  });

  test("completing a step twice is a no-op (idempotent retry)", () => {
    const once = completeStep(fresh(), "sense");
    expect(completeStep(once, "sense")).toEqual(once);
  });

  test("finishing every step completes the run; a closed run has no next step and rejects more", () => {
    let run = fresh();
    for (const s of DAILY_PLAN) run = completeStep(run, s);
    expect(run.status).toBe("completed");
    expect(nextStep(run)).toBeNull();
    expect(() => completeStep(run, "sense")).toThrow("run_closed");
  });

  test("a step outside the plan is rejected", () => {
    expect(() => completeStep(fresh(), "launch_rockets")).toThrow("step_not_in_plan");
  });

  test("paused and failed runs still resume at the next unfinished step", () => {
    const failed: RunCheckpoint = { ...completeStep(fresh(), "read_state"), status: "failed" };
    expect(nextStep(failed)).toBe("sense");
    expect(nextStep({ ...failed, status: "paused" })).toBe("sense");
    expect(nextStep({ ...failed, status: "abandoned" })).toBeNull();
  });

  test("run keys are deterministic per schedule slot, so a retried schedule reuses the run", () => {
    expect(runKey("daily", "2026-03-09")).toBe("daily.2026-03-09");
    expect(runKey("daily", "2026-03-09")).toBe(runKey("daily", "2026-03-09"));
    expect(runKey("adhoc", "2026-03-09", "Backfill Nigeria!")).toBe("adhoc.2026-03-09.backfill-nigeria-");
  });

  test("the resume verb returns the next unfinished step from stored state (HTTP)", async () => {
    const TOKEN = "r".repeat(40);
    const stored = { run: { id: "r1", status: "running", plan: [...DAILY_PLAN], stepsDone: ["read_state", "sense"], cursor: { senseDate: "2026-03-09" } }, nextStep: "score", remaining: ["score", "decide", "create", "distribute", "learn"] };
    const rpc: GrowthRpc = async (fn) => (fn === "growth_api_rate_count" ? { data: { count: 0 }, error: null } : fn === "growth_api_read_state" ? { data: stored, error: null } : { data: {}, error: null });
    const res = await handleGrowthRequest(new Request("http://x.test/api/growth/resume", { headers: { authorization: `Bearer ${TOKEN}` } }), "resume", { rpc, token: TOKEN });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.result.nextStep).toBe("score");
    expect(body.result.run.cursor.senseDate).toBe("2026-03-09");
  });

  test("SQL run state mirrors the domain rule (migration text)", async () => {
    const fs = await import("node:fs");
    const sql = fs.readFileSync("supabase/migrations/0069_growth_api.sql", "utf8");
    expect(sql).toMatch(/r\.status in \('completed', 'abandoned'\) then null else v_remaining->0/);
    expect(sql).toMatch(/on conflict \(run_key\) do nothing/);
  });
});
