"use client";
/**
 * The in-progress sign-up (between screens). Kept in sessionStorage so a reload
 * doesn't lose it, and it disappears when the tab closes. Holds a password
 * HASH only, never the password. No account exists until the email code is
 * confirmed (or Google has verified the email).
 */
import { useSyncExternalStore } from "react";
import type { Level } from "@/lib/store";

export interface OptionalChoices {
  personalise: boolean;
  aiProfile: boolean;
  anonImprove: boolean;
  reminders: boolean;
}

export interface SignupDraft {
  method: "email" | "google";
  /**
   * Country used ONLY for the phone dialling code. It is never an education country, citizenship or residence.
   */
  phoneCountry: string;
  /**
   * A SUGGESTION for the education country (from the edge country hint). Never confirmed here: the person confirms
   * "Where are you currently studying?" in onboarding or on Home. Kept as `country` for older drafts.
   */
  country: string;
  countrySource: "ip" | "manual";
  fullName: string;
  email: string;
  phone: string; // E.164
  passwordHash: string | null;
  level: Level | "";
  isAdult: boolean;
  terms: boolean;
  optional: OptionalChoices;
  /** Google path: the chooser account that was picked. */
  googleVerified?: boolean;
}

export const emptyDraft: SignupDraft = {
  method: "email",
  phoneCountry: "",
  country: "",
  countrySource: "manual",
  fullName: "",
  email: "",
  phone: "",
  passwordHash: null,
  level: "",
  isAdult: true,
  terms: false,
  optional: { personalise: false, aiProfile: false, anonImprove: false, reminders: true },
};

const KEY = "pv:signup";
let cache: SignupDraft | null = null;
const subs = new Set<() => void>();

function load(): SignupDraft {
  if (cache) return cache;
  if (typeof window === "undefined") return emptyDraft;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    cache = raw ? { ...emptyDraft, ...(JSON.parse(raw) as Partial<SignupDraft>) } : emptyDraft;
  } catch {
    cache = emptyDraft;
  }
  return cache;
}

export function getDraft(): SignupDraft {
  return load();
}

export function setDraft(patch: Partial<SignupDraft>) {
  cache = { ...load(), ...patch };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* private mode: keep in memory */
  }
  subs.forEach((s) => s());
}

export function clearDraft() {
  cache = emptyDraft;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  subs.forEach((s) => s());
}

export function useDraft(): SignupDraft {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    load,
    () => emptyDraft,
  );
}
