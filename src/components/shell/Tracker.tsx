"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { send, setTrackContext } from "@/lib/analytics";
import { getState, useStore, type State } from "@/lib/store";
import { captureReturn, configureProductEvents, trackProduct } from "@/lib/product-events";

const selCtx = (s: State) => `${s.user ? 1 : 0}${s.plan.tier === "plus" ? 1 : 0}`;

/** Sends a page view on every route change and the visible time spent on the page when leaving it. */
export function Tracker() {
  const path = usePathname();
  const c = useStore(selCtx);
  const first = useRef(true);
  const page = useRef<{ path: string; ms: number; since: number | null } | null>(null);

  useEffect(() => setTrackContext({ si: c[0] === "1", pl: c[1] === "1" }), [c]);

  // Account-linked product events need a signed-in person AND their optional "anonymised improvement data" choice.
  useEffect(() => {
    configureProductEvents({ signedIn: () => Boolean(getState().user), consent: () => getState().consents.anonImprove.on });
  }, []);
  useEffect(() => captureReturn(c[0] === "1"), [c]);
  useEffect(() => {
    if (/^\/app\/s\/[^/]+$/.test(path)) trackProduct("match_opened");
  }, [path]);

  useEffect(() => {
    const flush = () => {
      const p = page.current;
      if (!p) return;
      const ms = p.ms + (p.since !== null ? Date.now() - p.since : 0);
      if (ms >= 500) send("time", { p: p.path, ms });
      p.ms = 0;
      p.since = document.visibilityState === "visible" ? Date.now() : null;
    };
    flush();
    page.current = { path, ms: 0, since: document.visibilityState === "visible" ? Date.now() : null };
    const extra: Record<string, unknown> = {};
    if (first.current) {
      first.current = false;
      if (document.referrer && !document.referrer.includes(location.host)) extra.r = document.referrer;
      const q = new URLSearchParams(location.search);
      if (q.get("utm_source") || q.get("ref")) extra.u = { s: q.get("utm_source") ?? q.get("ref"), m: q.get("utm_medium"), c: q.get("utm_campaign") };
    }
    send("view", { p: path, ...extra });

    const onVis = () => {
      const p = page.current;
      if (!p) return;
      if (document.visibilityState === "hidden") flush();
      else p.since = Date.now();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
    };
  }, [path]);

  return null;
}
