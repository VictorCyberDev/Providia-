import { test, expect } from "@playwright/test";
import { GROWTH_STEPS, resumeGrowthRun, type GrowthRunStore, type GrowthStep } from "../../lib/growth/resumable-runner";
import type { GrowthRunEvidence } from "../../lib/growth/run-completion-gates";
function harness(evidence: GrowthRunEvidence) {
 const state = { status: "paused", steps_done: ["sense"], cursor: { senseDate: "2026-11-03" } as Record<string,unknown>, failures: [] as string[], acquired: false };
 const store: GrowthRunStore = {
  async load() { return state; },
  async acquire() { state.acquired = true; return true; },
  async checkpoint(_key, step, cursor) { state.steps_done.push(step); state.cursor = cursor; },
  async recordFailure(_key, step) { state.failures.push(step); },
  async loadEvidence() { return evidence; },
  async completeIfVerified() { state.status = "completed"; return true; },
  async release() { state.acquired = false; }
 };
 const called: string[] = [];
 const executors = Object.fromEntries(GROWTH_STEPS.map(step => [step, async ({cursor}: {cursor: Record<string,unknown>}) => { called.push(step); return {...cursor, lastStep:step}; }])) as Record<GrowthStep, ({cursor}: {cursor: Record<string,unknown>}) => Promise<Record<string,unknown>>>;
 return { state, store, executors, called };
}
test("resumes from checkpoint and refuses false completion", async () => {
 const h = harness({opportunities:[],acquisitionAssets:[],commercialDossiers:[],ambassadors:[],interventions:[]});
 const result = await resumeGrowthRun("daily.2026-11-03", h.store, h.executors);
 expect(result.status).toBe("incomplete");
 expect(h.called).not.toContain("sense");
 expect(h.called).toContain("learn");
 expect(h.state.status).not.toBe("completed");
 expect(h.state.acquired).toBe(false);
});
test("step failure checkpoints only prior successful steps", async () => {
 const h = harness({opportunities:[],acquisitionAssets:[],commercialDossiers:[],ambassadors:[],interventions:[]});
 h.executors.score = async () => { throw new Error("failed"); };
 const result = await resumeGrowthRun("daily.2026-11-03", h.store, h.executors);
 expect(result.missing).toContain("score");
 expect(h.state.steps_done).not.toContain("score");
 expect(h.state.acquired).toBe(false);
});
