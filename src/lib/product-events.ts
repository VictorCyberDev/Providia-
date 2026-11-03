"use client";
import { track } from "@/lib/analytics";
import { parseReturnSource, scrubProperties, shouldFire, type ProductEvent, type ReturnSource } from "@/domain/analytics/events";
import { supabase } from "@/lib/supabase/client";

/**
 * Product events (activation funnel, retention, return attribution). Two sinks, both privacy-bounded:
 *  1. First-party anonymous counter (/api/t): the event NAME only. It cannot be linked to a person.
 *  2. Account-linked record (record_product_event, migration 0139): only when the signed-in person has the optional
 *     "anonymised improvement data" choice ON. Coarse properties only (src/domain/analytics/events.ts scrubProperties).
 * This module does not import the store (the store imports it), so the consent gate is injected by <Tracker />.
 */
let gate: () => boolean = () => false;
export const configureProductEvents = (g: { accountLinked: () => boolean }) => void (gate = g.accountLinked);

const FIRED_KEY = "pv:pe:fired:v1";
const SESSION_RETURN_KEY = "pv:pe:return";

function readFired(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(FIRED_KEY) || "[]") as string[]);
  } catch {
    return new Set();
  }
}
function writeFired(s: Set<string>) {
  try {
    window.localStorage.setItem(FIRED_KEY, JSON.stringify([...s].slice(-60)));
  } catch {
    /* private mode: milestones may fire again, which is harmless */
  }
}

export function currentReturnSource(): ReturnSource {
  try {
    return (window.sessionStorage.getItem(SESSION_RETURN_KEY) as ReturnSource | null) ?? "direct";
  } catch {
    return "direct";
  }
}

export function trackProduct(name: ProductEvent, props?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const fired = readFired();
  if (!shouldFire(name, fired)) return;
  fired.add(name);
  writeFired(fired);
  const safe = scrubProperties(props);
  track(name, safe);
  if (!gate()) return;
  const sb = supabase();
  if (!sb) return;
  void sb.rpc("record_product_event", { p_name: name, p_props: safe, p_return: currentReturnSource() }).then(
    () => undefined,
    () => undefined,
  );
}

/** Once per browser session: remember where this visit came from (?pv_return=...) and report a returning visit. */
export function captureReturn(signedIn: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (window.sessionStorage.getItem(SESSION_RETURN_KEY)) return;
    const source = parseReturnSource(window.location.search);
    window.sessionStorage.setItem(SESSION_RETURN_KEY, source);
    const prev = window.localStorage.getItem("pv:lastSeen");
    window.localStorage.setItem("pv:lastSeen", String(Date.now()));
    if (signedIn && prev) trackProduct("session_returned", { source });
  } catch {
    /* storage blocked: attribution is best-effort */
  }
}
