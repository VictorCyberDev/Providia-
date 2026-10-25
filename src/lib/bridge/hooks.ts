/**
 * Evidence-changed listener channels shared by Learn and Mastery. Evidence is already stored when a channel fires, so a listener can
 * only react (for example recompute readiness); it can never change what was recorded, and its failure is swallowed.
 *
 * The sets live on globalThis, not in module scope: Next.js can bundle one module into several server entry points (a route handler
 * and instrumentation each get their own copy), and a listener registered through one copy must be seen by the other.
 */
export type EvidenceListener = (userId: string, skills: string[]) => void | Promise<void>;
export type Channel = "mastery" | "learn";

const KEY = Symbol.for("providia.bridge.evidence-listeners");
type Store = Record<Channel, Set<EvidenceListener>>;

function store(): Store {
  const g = globalThis as unknown as Record<symbol, Store | undefined>;
  return (g[KEY] ??= { mastery: new Set(), learn: new Set() });
}

export function listenersFor(channel: Channel): Set<EvidenceListener> {
  return store()[channel];
}

export function subscribe(channel: Channel, fn: EvidenceListener): () => void {
  listenersFor(channel).add(fn);
  return () => listenersFor(channel).delete(fn);
}

/** Calls every listener in turn. A throwing listener never stops the others and never reaches the caller. */
export async function fire(channel: Channel, userId: string, skills: string[]): Promise<void> {
  if (skills.length === 0) return;
  for (const l of [...listenersFor(channel)]) {
    try {
      await l(userId, skills);
    } catch {
      /* evidence is stored; whoever listens recomputes on next read */
    }
  }
}
