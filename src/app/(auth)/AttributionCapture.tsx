"use client";
import { useEffect } from "react";
import { authHeader, supabase } from "@/lib/supabase/client";

/**
 * Additive attribution capture for the sign-up screens (M23). Renders nothing. Only when this browser arrived through an invite (the strictly
 * necessary pv_ref cookie, or ?ref= in the address) and a session exists, it asks the server ONCE to record the keyed one-way network code of
 * this request against the new account's own referral. The address is never stored. If it cannot run (offline, no session yet) nothing happens
 * and the network stays unknown, which the rules treat as unknown, not suspicious. No third-party code, no fingerprinting, no storage of ids.
 */
const FLAG = "pv_net_sent";

function arrivedViaInvite(): boolean {
  try {
    return /(?:^|; )pv_ref=[a-z0-9]+/.test(document.cookie) || /[?&]ref=[a-z0-9]+/i.test(window.location.search);
  } catch {
    return false;
  }
}
const alreadySent = () => {
  try {
    return sessionStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
};
const markSent = () => {
  try {
    sessionStorage.setItem(FLAG, "1");
  } catch {
    /* storage blocked: the server ignores repeats anyway */
  }
};

export function AttributionCapture() {
  useEffect(() => {
    if (!arrivedViaInvite() || alreadySent()) return;
    let cancelled = false;
    const send = async () => {
      if (cancelled || alreadySent()) return;
      const headers = await authHeader();
      if (!headers.Authorization) return;
      markSent();
      await fetch("/api/partners/referral/network", { method: "POST", headers, credentials: "same-origin", keepalive: true }).catch(() => {});
    };
    void send();
    const sub = supabase()?.auth.onAuthStateChange((_event, session) => {
      if (session) void send();
    });
    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, []);
  return null;
}
