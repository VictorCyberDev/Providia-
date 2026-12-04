"use client";

import { track } from "@/lib/analytics";
import { getState } from "@/lib/store";
import { beginScholarshipSave, consumeSaveIntent, finishScholarshipSave, readSaveIntent, SCHOLARSHIP_SAVE_PILOT } from "@/lib/scholarship-save-intent";

const CHANGE = "pv:scholarship-save-intent:change";
export const subscribeSaveIntent = (listener: () => void) => {
  window.addEventListener(CHANGE, listener);
  return () => window.removeEventListener(CHANGE, listener);
};
const changed = () => window.dispatchEvent(new Event(CHANGE));

export function getPendingScholarshipSlug(): string | null {
  if (!SCHOLARSHIP_SAVE_PILOT || typeof window === "undefined") return null;
  try { return readSaveIntent(window.sessionStorage)?.slug ?? null; } catch { return null; }
}

export function rememberScholarshipIntent(slug: string, fromSignup: boolean) {
  try {
    if (!SCHOLARSHIP_SAVE_PILOT) return;
    const result = beginScholarshipSave(window.sessionStorage, slug, fromSignup, getState().cookieConsent?.analytics === true);
    if (result.changed) changed();
    if (result.trackStart) track("scholarship_save_signup_start");
  } catch { /* Blocked storage must not block the CTA. */ }
}

export function clearScholarshipIntent(slug?: string) {
  try {
    const intent = consumeSaveIntent(window.sessionStorage, slug);
    if (intent) changed();
    return intent;
  } catch { return null; }
}

export function completeScholarshipIntent(slug: string) {
  if (!SCHOLARSHIP_SAVE_PILOT) return;
  try {
    const result = finishScholarshipSave(window.sessionStorage, slug, getState().cookieConsent?.analytics === true);
    if (result.consumed) changed();
    if (result.trackComplete) track("scholarship_save_signup_complete");
  } catch { /* Blocked storage must not block the save. */ }
}
