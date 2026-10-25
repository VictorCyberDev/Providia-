/** Resumable runs: a run is a plan of named steps; the checkpoint is the set of done steps plus a cursor. Mirrors growth_run_state() in SQL. */

export const DAILY_PLAN = ["read_state", "sense", "score", "decide", "create", "distribute", "learn"] as const;
export const WEEKLY_PLAN = ["read_state", "sense", "score", "decide", "outreach", "experiments", "learn"] as const;

export interface RunCheckpoint {
  plan: readonly string[];
  stepsDone: readonly string[];
  status: "running" | "paused" | "completed" | "failed" | "abandoned";
}

/** The next unfinished step in plan order, or null when the run is complete or closed. Unknown steps in stepsDone are ignored. */
export function nextStep(run: RunCheckpoint): string | null {
  if (run.status === "completed" || run.status === "abandoned") return null;
  const done = new Set(run.stepsDone);
  return run.plan.find((s) => !done.has(s)) ?? null;
}

export function remainingSteps(run: RunCheckpoint): string[] {
  const done = new Set(run.stepsDone);
  return run.plan.filter((s) => !done.has(s));
}

/** Idempotent: completing an already done step changes nothing; a step outside the plan is rejected. */
export function completeStep(run: RunCheckpoint, step: string): RunCheckpoint {
  if (!run.plan.includes(step)) throw new Error("step_not_in_plan");
  if (run.status === "completed" || run.status === "abandoned") throw new Error("run_closed");
  const stepsDone = run.stepsDone.includes(step) ? run.stepsDone : [...run.stepsDone, step];
  const allDone = run.plan.every((s) => stepsDone.includes(s));
  return { ...run, stepsDone, status: allDone && run.status === "running" ? "completed" : run.status };
}

/** Run key for a scheduled run, so a retried schedule fires the same run instead of a second one. */
export function runKey(kind: "daily" | "weekly" | "adhoc", isoDate: string, label = ""): string {
  return `${kind}.${isoDate}${label ? `.${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}` : ""}`;
}
