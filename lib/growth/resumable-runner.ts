import { evaluateGrowthRun, type GrowthRunEvidence } from "./run-completion-gates";

/**
 * Adapter contract: implement using existing authenticated server-side Supabase
 * client and trusted publication workflows. Never use browser credentials.
 */
export interface GrowthRunStore {
  load(runKey: string): Promise<{ status: string; steps_done: string[]; cursor: Record<string, unknown> } | null>;
  acquire(runKey: string, leaseSeconds: number): Promise<boolean>;
  checkpoint(runKey: string, step: string, cursor: Record<string, unknown>): Promise<void>;
  recordFailure(runKey: string, step: string, message: string): Promise<void>;
  loadEvidence(runKey: string): Promise<GrowthRunEvidence>;
  completeIfVerified(runKey: string, expectedSteps: string[]): Promise<boolean>;
  release(runKey: string): Promise<void>;
}
export const GROWTH_STEPS = ["read_state", "sense", "score", "decide", "create", "distribute", "learn"] as const;
export type GrowthStep = typeof GROWTH_STEPS[number];
export type StepExecutor = (args: { runKey: string; cursor: Record<string, unknown> }) => Promise<Record<string, unknown>>;

/**
 * Runs at most one owned execution at a time, checkpoints after each step,
 * and resumes from the last verified checkpoint. Completion is evidence-gated.
 *
 * Integration requirement: acquire/checkpoint/completeIfVerified must be atomic
 * database operations with lease fencing. A simple SELECT then UPDATE is unsafe.
 */
export async function resumeGrowthRun(
  runKey: string,
  store: GrowthRunStore,
  executors: Record<GrowthStep, StepExecutor>,
  leaseSeconds = 120
): Promise<{ status: "busy" | "incomplete" | "completed"; missing?: string[] }> {
  if (!(await store.acquire(runKey, leaseSeconds))) return { status: "busy" };
  try {
    const run = await store.load(runKey);
    if (!run) throw new Error("Growth Run not found");
    if (run.status === "completed") return { status: "completed" };
    let cursor = run.cursor ?? {};
    const completed = new Set(run.steps_done ?? []);
    for (const step of GROWTH_STEPS) {
      if (completed.has(step)) continue;
      try {
        cursor = await executors[step]({ runKey, cursor });
        await store.checkpoint(runKey, step, cursor);
        completed.add(step);
      } catch (error) {
        await store.recordFailure(runKey, step, error instanceof Error ? error.message : "Unknown step failure");
        return { status: "incomplete", missing: [step] };
      }
    }
    const gates = evaluateGrowthRun(await store.loadEvidence(runKey), runKey);
    if (!gates.complete) {
      await store.recordFailure(runKey, "completion_gates", "Missing: " + gates.missing.join(", "));
      return { status: "incomplete", missing: gates.missing };
    }
    const persisted = await store.completeIfVerified(runKey, [...GROWTH_STEPS]);
    return persisted ? { status: "completed" } : { status: "incomplete", missing: ["database_verification"] };
  } finally {
    await store.release(runKey);
  }
}
