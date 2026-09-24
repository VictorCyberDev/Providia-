"use client";
/**
 * Session helpers shared by the sign-up, login and Google paths.
 * Demo mode: one person per browser. Everything stays in localStorage.
 */
import { chideraState } from "@/lib/demoSeed";
import { actions, defaultProfile, defaultState, getState, POLICY, replaceState, setState, uid, type State, type User } from "@/lib/store";
import { services } from "@/services";
import type { AccountRecord } from "@/services/types";
import type { SignupDraft } from "./signupDraft";

const OWNER = "pv:auth:owner";
const SAMPLE_EMAIL = "chidera.nwosu@example.com";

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
  return { ...defaultState, settings: s.settings, cookieConsent: s.cookieConsent, admin: s.admin, seenColdOpen: true };
}

/** Where to go after logging in: a safe same-origin ?next= or the app. */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

/** Log in to an existing (demo) account. */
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
  if (rec.email === SAMPLE_EMAIL && previousOwner !== SAMPLE_EMAIL) {
    // The sample persona: load her fictional profile, applications and vault.
    replaceState({ ...chideraState({ settings: s.settings, cookieConsent: s.cookieConsent, admin: s.admin }), user });
  } else if (previousOwner && previousOwner !== rec.email) {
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
      phone: d.phone,
      level: d.level,
      isAdult: d.isAdult,
      guardian: d.isAdult ? null : { name: "", email: "", status: "none" },
    },
  });
  setOwner(user.email);
  actions.logConsent({ layer: "account", key: "terms", action: "accepted", version: `${POLICY.terms} · Privacy ${POLICY.privacy}`, variant: "signup" });
  (["personalise", "aiProfile", "anonImprove", "reminders"] as const).forEach((k) => {
    // Under-18s: AI drafting stays off until a guardian approves.
    const on = k === "aiProfile" && !d.isAdult ? false : d.optional[k];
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

/** After sign-up: adults go to onboarding; "under 18" goes to the age step first. */
export const afterSignupHref = (isAdult: boolean) => (isAdult ? "/onboarding" : "/age");
