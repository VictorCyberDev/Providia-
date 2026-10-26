import { subscribe, type EvidenceListener } from "./hooks";

/**
 * One place that connects "evidence changed" to whoever recomputes readiness. The orchestrator calls this once at server start
 * (see docs/integration/bridge.md):
 *
 *   registerEvidenceHooks({ onEvidenceChanged: (userId, skills) => recomputeReadiness(userId) });
 *
 * The same listener is attached to every channel that can change evidence: Mastery (project_accepted, simulation_passed,
 * assessment_passed) and Learn (lesson_completed, assessment_passed). Both channels fire only after the ledger write succeeded.
 *
 * Idempotent: calling it again with the same listener changes nothing (so hot reloads and repeated instrumentation `register()` calls
 * cannot double-fire); calling it with a different listener replaces the previous one. It takes the listeners as parameters on purpose:
 * this module never imports the career workstream.
 */
export interface EvidenceHooks {
  /** Attached to Mastery and Learn unless a more specific listener is given. */
  onEvidenceChanged?: EvidenceListener;
  onMasteryEvidenceChanged?: EvidenceListener;
  onLearnEvidenceChanged?: EvidenceListener;
}

const KEY = Symbol.for("providia.bridge.registration");
interface Registration { mastery?: EvidenceListener; learn?: EvidenceListener; off: Array<() => void> }

export function registerEvidenceHooks(hooks: EvidenceHooks): () => void {
  const g = globalThis as unknown as Record<symbol, Registration | undefined>;
  const mastery = hooks.onMasteryEvidenceChanged ?? hooks.onEvidenceChanged;
  const learn = hooks.onLearnEvidenceChanged ?? hooks.onEvidenceChanged;
  const have = g[KEY];
  if (have && have.mastery === mastery && have.learn === learn) return () => unregisterEvidenceHooks();
  if (have) for (const off of have.off) off();
  const off: Array<() => void> = [];
  if (mastery) off.push(subscribe("mastery", mastery));
  if (learn) off.push(subscribe("learn", learn));
  g[KEY] = { mastery, learn, off };
  return () => unregisterEvidenceHooks();
}

export function unregisterEvidenceHooks(): void {
  const g = globalThis as unknown as Record<symbol, Registration | undefined>;
  for (const off of g[KEY]?.off ?? []) off();
  g[KEY] = undefined;
}
