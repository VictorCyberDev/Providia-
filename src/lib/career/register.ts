import { onMasteryEvidenceChanged } from "@/lib/mastery/runtime";
import { recomputeCareerSafely } from "./recompute";

/**
 * Registers the career feedback loop with Mastery's evidence-changed hook. Call once at server start (for example from src/instrumentation.ts,
 * see docs/integration/career.md). Safe to call more than once (dev reloads): only the first call registers.
 * Learn is wired separately with withCareerRecompute (recompute.ts) because Learn exposes a recorder, not a listener.
 */
const KEY = Symbol.for("providia.career.feedbackLoop");
type G = typeof globalThis & { [KEY]?: () => void };

export function registerCareerFeedbackLoop(): () => void {
  const g = globalThis as G;
  if (g[KEY]) return g[KEY]!;
  const off = onMasteryEvidenceChanged(async (userId) => {
    await recomputeCareerSafely(userId);
  });
  const unregister = () => {
    off();
    delete g[KEY];
  };
  g[KEY] = unregister;
  return unregister;
}
