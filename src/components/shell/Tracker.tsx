"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { send, setTrackContext } from "@/lib/analytics";
import { optionalAnalyticsAllowed } from "@/lib/analytics-privacy";
import { useHydrated, useStore, type State } from "@/lib/store";

const selCtx = (s: State) => `${s.user ? 1 : 0}${s.plan.tier === "plus" ? 1 : 0}`;
const selAnalytics = (s: State) => optionalAnalyticsAllowed(s.cookieConsent);

/** Measures only the consented portion of a route visit, without replaying its arrival. */
export function Tracker() {
  const path = usePathname();
  const c = useStore(selCtx);
  const allowed = useStore(selAnalytics);
  const hydrated = useHydrated();
  const visit = useRef<{ path: string; viewed: boolean } | null>(null);
  const timer = useRef<{ path: string; since: number | null } | null>(null);

  useEffect(() => setTrackContext({ si: c[0] === "1", pl: c[1] === "1" }), [c]);

  useEffect(() => {
    if (!hydrated) return;
    const first = visit.current === null;
    if (visit.current?.path !== path) visit.current = { path, viewed: false };

    const flush = () => {
      const p = timer.current;
      if (!p || p.since === null) return;
      const ms = Date.now() - p.since;
      if (ms >= 500) send("time", { p: p.path, ms });
      p.since = document.visibilityState === "visible" ? Date.now() : null;
    };

    if (!allowed) {
      // Do not include either the pre-consent interval or time since withdrawal.
      timer.current = null;
      return;
    }

    const current = visit.current;
    if (!current.viewed) {
      const extra: Record<string, unknown> = {};
      // A grant on the already-open page does not replay referrer or campaign data.
      if (first) {
        if (document.referrer && !document.referrer.includes(location.host)) extra.r = document.referrer;
        const q = new URLSearchParams(location.search);
        if (q.get("utm_source") || q.get("ref")) extra.u = { s: q.get("utm_source") ?? q.get("ref"), m: q.get("utm_medium"), c: q.get("utm_campaign") };
      }
      current.viewed = send("view", { p: path, ...extra });
      if (!current.viewed) {
        timer.current = null;
        return;
      }
    }
    if (timer.current?.path !== path) {
      flush();
      timer.current = { path, since: document.visibilityState === "visible" ? Date.now() : null };
    }

    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
      else if (timer.current) timer.current.since = Date.now();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
    };
  }, [allowed, hydrated, path]);

  return null;
}
