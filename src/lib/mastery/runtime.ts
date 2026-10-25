import { recordEvidence } from "@/lib/career/evidence-server";
import { groqJudge } from "./judge";
import type { MasteryDeps } from "./service";
import { supabaseMasteryStore } from "./supabase-store";

/**
 * Evidence-changed hook. Mastery never computes readiness (the career domain owns that). The orchestrator registers a
 * listener once, e.g. in src/instrumentation.ts or the career workstream's module init:
 *   import { onMasteryEvidenceChanged } from "@/lib/mastery/runtime";
 *   onMasteryEvidenceChanged((userId, skills) => recomputeReadiness(userId));
 */
type Listener = (userId: string, skills: string[]) => void | Promise<void>;
const listeners = new Set<Listener>();
export function onMasteryEvidenceChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Production dependencies: Supabase store, the evidence ledger recorder, the Groq evaluator (absent without a key). */
export function masteryDeps(): MasteryDeps {
  return {
    store: supabaseMasteryStore(),
    record: recordEvidence,
    judge: groqJudge(),
    onEvidenceChanged: async (userId, skills) => {
      for (const l of listeners) await l(userId, skills);
    },
  };
}
