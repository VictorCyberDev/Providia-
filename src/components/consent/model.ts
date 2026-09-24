/**
 * Cookie-layer consent model (Cookies + ConsentMap boards).
 *
 * PHASE 1 NOTE — nothing optional exists yet. The demo build loads no analytics,
 * no personalisation cookies, no ad code and no marketing SDK, so there is nothing
 * to gate: every category below is a *recorded choice* that Phase 2 code must read
 * (via `getState().cookieConsent`) before loading anything optional. Until a choice
 * is made (`cookieConsent === null`) the strictest state applies everywhere.
 */
import type { CookieConsent } from "@/lib/store";

export type Category = "analytics" | "personalisation" | "advertising" | "marketing";
export type Choices = Record<Category, boolean>;

export const NONE: Choices = { analytics: false, personalisation: false, advertising: false, marketing: false };
export const ALL: Choices = { analytics: true, personalisation: true, advertising: true, marketing: true };

export const CATEGORIES: Array<{ key: Category; label: string; description: string }> = [
  { key: "analytics", label: "Analytics", description: "Counts visits and taps to fix confusing screens. No cross-site tracking." },
  { key: "personalisation", label: "Personalisation", description: "Remembers filters and suggests articles on this device." },
  { key: "advertising", label: "Advertising", description: "Ads on public articles only. Personalised ads use cookies from partners." },
  { key: "marketing", label: "Marketing messages", description: "Occasional product news by push. Never SMS." },
];

export function choicesOf(c: CookieConsent | null): Choices {
  if (!c) return NONE;
  return { analytics: c.analytics, personalisation: c.personalisation, advertising: c.advertising, marketing: c.marketing };
}

/* ---------- IAB TCF v2.2 simulation (EEA/UK/CH). No real CMP is loaded. ---------- */

export const TCF_PARTNER_COUNT = 142;

/** Consent purposes, mapped onto our four categories. */
export const TCF_PURPOSES: Array<{ id: string; label: string; description: string; maps: Category }> = [
  { id: "p3-4", label: "Personalised advertising", description: "Create a profile and use it to select ads on public articles.", maps: "advertising" },
  { id: "p5-6", label: "Personalised content", description: "Use what you read here to suggest articles on this device.", maps: "personalisation" },
  { id: "p8-9", label: "Content measurement and audience research", description: "Count visits and taps, in aggregate, to improve screens.", maps: "analytics" },
  { id: "mkt", label: "Product news", description: "Occasional product news by push. Never SMS.", maps: "marketing" },
];

/** Legitimate-interest purposes, each with its own "Object" (Cookies board 11.4). */
export const TCF_LI_PURPOSES: Array<{ id: string; label: string; partners: number }> = [
  { id: "li-7", label: "Measure advertising performance", partners: 38 },
  { id: "li-8", label: "Measure content performance", partners: 21 },
  { id: "li-9", label: "Understand audiences", partners: 17 },
  { id: "li-10", label: "Develop and improve services", partners: 44 },
];
