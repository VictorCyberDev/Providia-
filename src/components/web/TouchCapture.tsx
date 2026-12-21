"use client";
import { useEffect } from "react";
import { channelOfTouch, parseTouch, type Touch } from "@/domain/attribution/touch";
import { analyticsSessionId, track } from "@/lib/analytics";
import { authHeader, supabase } from "@/lib/supabase/client";

/**
 * Records how this browser arrived (campaign tags, referral code, external referrer host, landing path; never the query string or full
 * referrer URL) and, once the visitor has an account, sends it to the server once so the signup can be attributed. A direct visit records
 * nothing. Nothing is sent before sign-in, no third party is involved, no fingerprinting. Renders nothing.
 */
const KEY = "pv_touch";
const SENT = "pv_touch_sent_v2";
const ORGANIC_SENT = "pv_organic_landing_sent";

function read(): { first: Touch | null; last: Touch | null } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as { first: Touch | null; last: Touch | null };
  } catch {
    return { first: null, last: null };
  }
}

export function TouchCapture() {
  useEffect(() => {
    try {
      const parsed = parseTouch(window.location.href, document.referrer);
      if (parsed) {
        const sid = analyticsSessionId();
        const t: Touch = { ...parsed, ...(sid ? { sessionId: sid } : {}) };
        const cur = read();
        localStorage.setItem(KEY, JSON.stringify({ first: cur.first ?? t, last: t }));
        if (channelOfTouch(t) === "organic_search") {
          const eventKey = `${t.sessionId ?? "no-session"}:${t.referrerHost ?? ""}:${t.landing}`;
          if (sessionStorage.getItem(ORGANIC_SENT) !== eventKey) {
            track("organic_landing");
            sessionStorage.setItem(ORGANIC_SENT, eventKey);
          }
        }
      }
    } catch {
      /* storage blocked: attribution stays unknown */
    }
    let cancelled = false;
    const send = async () => {
      const { first, last } = read();
      if (cancelled || !first) return;
      try {
        if (localStorage.getItem(SENT) === (last ?? first).at) return;
      } catch {
        return;
      }
      const headers = await authHeader();
      if (!headers.Authorization) return;
      const signupSessionId = analyticsSessionId();
      const res = await fetch("/api/attribution/claim", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ first, last: last ?? first, ...(signupSessionId ? { signupSessionId } : {}) }) }).catch(() => null);
      if (res?.ok) {
        try {
          localStorage.setItem(SENT, (last ?? first).at);
        } catch {
          /* the server ignores repeats */
        }
      }
    };
    void send();
    const sub = supabase()?.auth.onAuthStateChange((_e, session) => {
      if (session) void send();
    });
    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, []);
  return null;
}
