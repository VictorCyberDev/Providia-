"use client";

/**
 * Demo-mode client store. Everything lives in this browser's localStorage
 * (documents in IndexedDB, see services/demo/storage). Nothing about a person
 * is ever sent to a server in Phase 1.
 */
import { useCallback, useSyncExternalStore } from "react";

export type ThemePref = "system" | "light" | "dark";
export type MotionPref = "system" | "reduce";
export type Plan = "free" | "plus" | "pro";
export type EmailQuotaState = "ok" | "near" | "exhausted";

export interface User {
  id: string;
  email: string;
  name: string;
  method: "email" | "google";
  createdAt: number;
}

export interface Profile {
  firstName: string;
  country: string; // ISO alpha-2 (residence)
  countrySource: "ip" | "manual";
  nationality: string;
  phone: string; // E.164, required but NEVER verified; never used for SMS/WhatsApp
  level: "secondary" | "undergraduate" | "masters" | "phd" | "";
  fields: string[];
  gpa: { value: number; scale: string; on4: number } | null;
  goals: string[];
  onboarded: boolean;
}

export interface ConsentState {
  version: string;
  decidedAt: number;
  /** Strictly necessary is always true and not a choice. */
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  ads: boolean;
  personalisedAds: boolean;
}

export interface ConsentLogEntry {
  at: number;
  source: "banner" | "preference-centre" | "signup" | "settings";
  summary: string;
}

export interface Draft {
  text: string;
  /** Characters inserted from AI suggestions (honest authorship meter). */
  aiChars: number;
  updatedAt: number;
  aiAccepted: number;
}

export interface RecRequest {
  id: string;
  refereeName: string;
  refereeEmail: string;
  relationship: string;
  due: string;
  status: "draft" | "requested" | "received";
  highlights: string[];
}

export type AppStatus = "planning" | "drafting" | "ready" | "submitted" | "decision";

export interface Application {
  id: string;
  oppId: string;
  status: AppStatus;
  createdAt: number;
  updatedAt: number;
  checklist: Record<string, boolean>;
  drafts: Record<string, Draft>;
  recs: RecRequest[];
  notes: string;
}

export interface VaultDoc {
  id: string;
  name: string;
  type: string; // requirements-matrix documentTypes key
  size: number;
  mime: string;
  addedAt: number;
  expires?: string;
  /** Present only when user opted into AI document processing. */
  aiSummary?: string;
}

export interface Notice {
  id: string;
  at: number;
  title: string;
  body: string;
  href?: string;
  read: boolean;
}

export interface State {
  v: 1;
  user: User | null;
  profile: Profile;
  consent: ConsentState | null;
  consentLog: ConsentLogEntry[];
  ai: { docProcessing: boolean; drafting: boolean };
  marketingEmails: boolean;
  saved: string[];
  applications: Application[];
  vault: VaultDoc[];
  notices: Notice[];
  notifications: { deadlines: boolean; matches: boolean; digest: boolean; push: boolean; quietHours: boolean };
  settings: { theme: ThemePref; motion: MotionPref; haptics: boolean; dataSaver: boolean; textScale: 1 | 1.1 | 1.2 };
  plan: Plan;
  admin: { emailQuota: EmailQuotaState; maintenance: boolean };
  recentSearches: string[];
}

export const defaultProfile: Profile = {
  firstName: "",
  country: "",
  countrySource: "manual",
  nationality: "",
  phone: "",
  level: "",
  fields: [],
  gpa: null,
  goals: [],
  onboarded: false,
};

export const defaultState: State = {
  v: 1,
  user: null,
  profile: defaultProfile,
  consent: null,
  consentLog: [],
  ai: { docProcessing: false, drafting: false },
  marketingEmails: false,
  saved: [],
  applications: [],
  vault: [],
  notices: [],
  notifications: { deadlines: true, matches: true, digest: false, push: false, quietHours: true },
  settings: { theme: "system", motion: "system", haptics: true, dataSaver: false, textScale: 1 },
  plan: "free",
  admin: { emailQuota: "ok", maintenance: false },
  recentSearches: [],
};

const KEY = "pv:state:v1";
let state: State = defaultState;
let loaded = false;
const listeners = new Set<() => void>();

function load(): State {
  if (loaded || typeof window === "undefined") return state;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<State>;
      state = {
        ...defaultState,
        ...parsed,
        profile: { ...defaultProfile, ...(parsed.profile ?? {}) },
        ai: { ...defaultState.ai, ...(parsed.ai ?? {}) },
        notifications: { ...defaultState.notifications, ...(parsed.notifications ?? {}) },
        settings: { ...defaultState.settings, ...(parsed.settings ?? {}) },
        admin: { ...defaultState.admin, ...(parsed.admin ?? {}) },
      };
    }
  } catch {
    state = defaultState;
  }
  return state;
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full / private mode — keep in memory */
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    loaded = false;
    load();
    listeners.forEach((l) => l());
  });
}

export function getState(): State {
  return load();
}

export function setState(updater: (s: State) => State): void {
  load();
  state = updater(state);
  persist();
  listeners.forEach((l) => l());
}

export function resetState(keep?: Partial<State>): void {
  state = { ...defaultState, ...keep };
  persist();
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const serverSnapshot = () => defaultState;

/** Subscribe to a slice of the store. Selector must return a stable reference for unchanged data. */
export function useStore<T>(selector: (s: State) => T): T {
  const get = useCallback(() => selector(load()), [selector]);
  const getServer = useCallback(() => selector(serverSnapshot()), [selector]);
  return useSyncExternalStore(subscribe, get, getServer);
}

/** True after the client store has hydrated (use to avoid flashing signed-out UI). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export const uid = (p = "id") => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

/* ---------- Common actions ---------- */

export const actions = {
  toggleSaved(oppId: string) {
    setState((s) => ({
      ...s,
      saved: s.saved.includes(oppId) ? s.saved.filter((x) => x !== oppId) : [oppId, ...s.saved],
    }));
  },
  startApplication(oppId: string): string {
    const existing = getState().applications.find((a) => a.oppId === oppId);
    if (existing) return existing.id;
    const id = uid("app");
    const now = Date.now();
    setState((s) => ({
      ...s,
      applications: [
        { id, oppId, status: "planning", createdAt: now, updatedAt: now, checklist: {}, drafts: {}, recs: [], notes: "" },
        ...s.applications,
      ],
    }));
    return id;
  },
  updateApplication(id: string, patch: (a: Application) => Application) {
    setState((s) => ({
      ...s,
      applications: s.applications.map((a) => (a.id === id ? { ...patch(a), updatedAt: Date.now() } : a)),
    }));
  },
  setConsent(c: Omit<ConsentState, "version" | "decidedAt" | "necessary">, source: ConsentLogEntry["source"], version: string) {
    const summary = `preferences:${c.preferences ? "on" : "off"}, analytics:${c.analytics ? "on" : "off"}, ads:${c.ads ? "on" : "off"}, personalised ads:${c.personalisedAds ? "on" : "off"}`;
    setState((s) => ({
      ...s,
      consent: { ...c, necessary: true, version, decidedAt: Date.now() },
      consentLog: [{ at: Date.now(), source, summary }, ...s.consentLog].slice(0, 50),
    }));
  },
  signOut() {
    setState((s) => ({ ...s, user: null }));
  },
  notify(n: Omit<Notice, "id" | "at" | "read">) {
    setState((s) => ({ ...s, notices: [{ ...n, id: uid("n"), at: Date.now(), read: false }, ...s.notices].slice(0, 40) }));
  },
};
