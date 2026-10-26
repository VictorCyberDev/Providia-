import { fire, subscribe, type EvidenceListener } from "@/lib/bridge/hooks";
import { recomputeCareerSafely } from "@/lib/career/recompute";
import { recordEvidence } from "@/lib/career/evidence-server";
import { groqJudge } from "./judge";
import type { MasteryDeps } from "./service";
import { supabaseMasteryStore } from "./supabase-store";

/**
 * Evidence-changed hook. Mastery never computes readiness (the career domain owns that). The orchestrator registers a
 * listener once through registerEvidenceHooks (src/lib/bridge/register.ts, see docs/integration/bridge.md), or directly:
 *   import { onMasteryEvidenceChanged } from "@/lib/mastery/runtime";
 *   onMasteryEvidenceChanged((userId, skills) => recomputeReadiness(userId));
 * The listener set lives on globalThis (src/lib/bridge/hooks.ts), so a registration made at server start is seen by every route bundle.
 */
export function onMasteryEvidenceChanged(fn: EvidenceListener): () => void {
  return subscribe("mastery", fn);
}

/** Production dependencies: Supabase store, the evidence ledger recorder, the Groq evaluator (absent without a key). */
export function masteryDeps(): MasteryDeps {
  return {
    store: supabaseMasteryStore(),
    record: recordEvidence,
    judge: groqJudge(),
    onEvidenceChanged: async (userId, skills) => {
      await recomputeCareerSafely(userId); // M14.7: accepted work changes the learner's career state
      await fire("mastery", userId, skills);
    },
  };
}
