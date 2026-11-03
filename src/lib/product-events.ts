"use client";
import { track } from "@/lib/analytics";
import { essentialProps, mayRecordLinked, parseReturnSource, scrubProperties, shouldFire, tierOf, type ProductEvent, type ReturnSource } from "@/domain/analytics/events";
import { supabase } from "@/lib/supabase/client";

/**
 * Product events (activation funnel, retention, return attribution). Two sinks, both privacy-bounded:
 *  1. First-party anonymous counter (/api/t): the event NAME only. It cannot be linked to a person.
 *  2. Account-linked record (record_product_event, migration 0139): when the signed-in person has the optional
 *     "anonymised improvement data" choice ON, OR for the short ESSENTIAL list when essential telemetry has been
 *     deliberately enabled (NEXT_PUBLIC_ESSENTIAL_TELEMETRY=on; default off, see docs/analytics-privacy.md). Coarse properties only.
 * This module does not import the store (the store imports it), so the consent gate is injected by <Tracker />.
 */
let gate: () => boolean = () => false;
let consent: () => boolean = () => false;
export const configureProductEvents = (g: { signedIn: () => boolean; consent: () => boolean }) => {
  gate = g.signedIn;
  consent = g.consent;
};
const consentOn = () => consent();
/** Off by default: see docs/analytics-privacy.md. */
const ESSENTIAL_ENABLED = process.env.NEXT_PUBLIC_ESSENTIAL_TELEMETRY === "on";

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
  // `gate` = signed in. Consent is checked below per tier.
  if (!gate()) return;
  const sb = supabase();
  if (!sb) return;
  if (!mayRecordLinked(name, { consent: consentOn(), essentialEnabled: ESSENTIAL_ENABLED })) return;
  const sent = tierOf(name) === "essential" && !consentOn() ? essentialProps(safe) : safe;
  void sb.rpc("record_product_event", { p_name: name, p_props: sent, p_return: currentReturnSource() }).then(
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
    if (source === "email" || source === "push" || source === "saved_deadline" || source === "new_match") trackProduct("notification_opened", { source });
  } catch {
    /* storage blocked: attribution is best-effort */
  }
}
