"use client";
/**
 * Session helpers shared by the sign-up, login and Google paths.
 * Demo mode: one person per browser. Everything stays in localStorage.
 */
import { actions, defaultProfile, defaultState, getState, POLICY, replaceState, setState, uid, type State, type User } from "@/lib/store";
import { services } from "@/services";
import type { AccountRecord } from "@/services/types";
import type { SignupDraft } from "./signupDraft";
import { track } from "@/lib/analytics";
import { trackProduct } from "@/lib/product-events";
import { safeNextPath } from "@/lib/safe-next";

const OWNER = "pv:auth:owner";

function owner(): string | null {
  try {
    return window.localStorage.getItem(OWNER);
  } catch {
    return null;
  }
}
function setOwner(email: string) {
  try {
    window.localStorage.setItem(OWNER, email);
  } catch {
    /* ignore */
  }
}

/** Keep device-level settings, drop the previous person's data. */
function freshFor(s: State): State {
  // Keep who invited you (referral programme) across the fresh start.
  const referral = s.referral?.referredBy ? { code: "", confirmed: 0, referredBy: s.referral.referredBy } : undefined;
  return { ...defaultState, settings: s.settings, cookieConsent: s.cookieConsent, admin: s.admin, seenColdOpen: true, ...(referral ? { referral } : {}) };
}

/** Where to go after logging in: a safe same-origin ?next= or the app. */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  return safeNextPath(next, fallback);
}

/** Log in to an existing account on this device. */
export function signInAccount(rec: AccountRecord, opts: { staySignedIn?: boolean; method?: "email" | "google" } = {}) {
  const s = getState();
  const user: User = {
    id: `u_${btoa(rec.email).slice(0, 10)}`,
    email: rec.email,
    fullName: rec.fullName,
    method: rec.method,
    emailVerified: true,
    passwordHash: rec.passwordHash,
    googleLinked: rec.googleLinked,
    createdAt: rec.createdAt,
    staySignedIn: opts.staySignedIn ?? true,
  };
  const previousOwner = s.user?.email ?? owner();
  if (previousOwner && previousOwner !== rec.email) {
    replaceState({ ...freshFor(s), user });
  } else {
    setState((x) => ({ ...x, user }));
  }
  setOwner(rec.email);
  void services.auth.saveAccount({ ...rec, staySignedIn: user.staySignedIn });
}

/**
 * Create the account once the email is verified (or Google verified it).
 * Records the Terms acceptance and each optional choice in the consent log.
 */
export async function completeSignup(d: SignupDraft) {
  track(d.method === "google" ? "signup_google" : "signup_email");
  const s = getState();
  const now = Date.now();
  const user: User = {
    id: uid("u"),
    email: d.email.trim().toLowerCase(),
    fullName: d.fullName.trim(),
    method: d.method,
    emailVerified: true,
    passwordHash: d.method === "email" ? d.passwordHash : null,
    googleLinked: d.method === "google",
    createdAt: now,
    staySignedIn: true,
  };
  replaceState({
    ...freshFor(s),
    user,
    profile: {
      ...defaultProfile,
      country: d.country,
      countrySource: d.countrySource,
      // Provenance (migration 0138): a country the person picked is confirmed; an untouched IP prefill is only a hint.
      locationFacts: { educationCountry: { source: d.countrySource === "ip" ? "ip" : "signup", confidence: d.countrySource === "ip" ? "inferred" : "confirmed", at: new Date(now).toISOString() } },
      phone: d.phone,
      level: d.level,
      isAdult: true,
      guardian: null,
    },
  });
  setOwner(user.email);
  trackProduct("signup_completed", { method: d.method });
  if (d.country) trackProduct("education_country_confirmed", { source: d.countrySource });
  if (d.level) trackProduct("education_level_set", { level: d.level });
  actions.logConsent({ layer: "account", key: "terms", action: "accepted", version: `${POLICY.terms} · Privacy ${POLICY.privacy}`, variant: "signup" });
  (["personalise", "aiProfile", "anonImprove", "reminders"] as const).forEach((k) => {
    const on = d.optional[k];
    actions.setAccountConsent(k, on, "signup");
  });
  await services.auth.saveAccount({
    email: user.email,
    fullName: user.fullName,
    method: user.method,
    passwordHash: user.passwordHash,
    googleLinked: user.googleLinked,
    createdAt: now,
    staySignedIn: true,
  });
  return user;
}

/** After sign-up everyone goes to onboarding: under-18s and adults get the same account. */
export const afterSignupHref = (_isAdult?: boolean) => "/onboarding";
