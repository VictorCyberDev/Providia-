"use client";
import { actions, type CookieConsent } from "@/lib/store";
import type { Choices } from "./model";

/** Random first-party id for A/B tests (experiments workstream). Not strictly necessary, so it exists only while analytics is allowed. */
export function syncExperimentCookie(analytics: boolean) {
  if (typeof document === "undefined") return;
  const has = document.cookie.split("; ").some((c) => c.startsWith("pv_xid="));
  if (analytics && !has) {
    const id = crypto.randomUUID().replace(/-/g, "");
    document.cookie = `pv_xid=${id}; Path=/; Max-Age=${60 * 60 * 24 * 180}; SameSite=Lax; Secure`;
  } else if (!analytics && has) {
    document.cookie = "pv_xid=; Path=/; Max-Age=0; SameSite=Lax; Secure";
  }
}

/** Single write path for the cookie layer: logged with timestamp, policy version, region and UI variant. */
export function saveCookieChoice(choices: Choices, region: "tcf" | "default", variant: CookieConsent["variant"], objections: string[] = []) {
  actions.setCookieConsent({ ...choices, region, variant, objections });
  syncExperimentCookie(Boolean(choices.analytics));
}
