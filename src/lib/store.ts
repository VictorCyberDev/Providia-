"use client";

/**
 * Demo-mode client store. Everything lives in this browser's localStorage
 * (documents in IndexedDB, see services/demo/storage). Nothing about a person
 * is ever sent to a server in Phase 1.
 *
 * Two consent layers are kept separate and never bundled (design/consent-state-map.md):
 *   - cookieConsent: the DEVICE layer (banner / Preference Centre)
 *   - account.consents: the PERSON layer (sign-up choices, Me › Privacy)
 */
import type { OpportunityType } from "@/data/types";
import { useCallback, useSyncExternalStore } from "react";
import type { Letterhead } from "@/data/letterheads";
import { track } from "@/lib/analytics";
import { trackProduct } from "@/lib/product-events";

export type ThemePref = "system" | "light" | "dark";
export type MotionPref = "system" | "reduce";
export type Plan = "free" | "plus";
export type EmailQuotaState = "ok" | "slow" | "capped" | "queued";
export type Level = "secondary" | "undergraduate" | "postgraduate";

export const POLICY = { terms: "v1.0", privacy: "v1.2", cookies: "v1.1", consentCard: "v1.0" } as const;

export interface User {
  id: string;
  email: string;
  fullName: string;
  method: "email" | "google";
  emailVerified: boolean;
  /** Demo only: SHA-256 of the password, never the password. Phase 2: server-side hash. */
  passwordHash: string | null;
  googleLinked: boolean;
  createdAt: number;
  staySignedIn: boolean;
}

export interface Profile {
  country: string; // ISO alpha-2, detected then confirmed
  countrySource: "ip" | "manual";
  phone: string; // E.164. REQUIRED but NEVER verified; never used to log in; no SMS/WhatsApp.
  level: Level | "";
  isAdult: boolean | null; // "I am 18 or older"
  dob: string | null; // only if the user chose to give it
  guardian: { name: string; email: string; status: "none" | "sent" | "approved" } | null;
  course: string;
  yearOfStudy: string; // e.g. "400 level"
  institution: string;
  fields: string[];
  /** Raw CGPA + scale exactly as the school reports it. Conversions are only ever "a guide". */
  cgpa: { value: number; scale: 4 | 5 | 7 | 10 } | null;
  exams: Record<string, { score?: string; year?: string; reg?: string; grades?: Array<{ subject: string; grade: string }> }>;
  onboardingStep: number;
  onboarded: boolean;
  skipped: string[];
  /** Context Engine: the result exactly as the institution reports it (CGPA, GPA, %, degree class, Abitur...). Takes precedence over `cgpa`. */
  result?: import("@/domain/context/types").AcademicResult;
  /** Optional (Intelligence): the kinds of opportunity the student wants. Empty/absent = not stated. */
  goals?: OpportunityType[];
  /** Optional (Intelligence): hard preferences. Absent fields = no preference. */
  constraints?: ProfileConstraints;
  /**
   * Context Engine (migration 0138), all optional and additive: absent on accounts that predate it.
   * `country` above stays the education country for legacy readers; these add what it could not say.
   */
  citizenshipCountries?: string[];
  residenceCountry?: string;
  destinationCountries?: string[];
  /** Where each location fact came from and how sure we are. A confirmed fact is never overwritten by an IP guess. */
  locationFacts?: Partial<Record<"educationCountry" | "residenceCountry" | "citizenshipCountries", { source: "user" | "signup" | "institution" | "ip" | "imported"; confidence: "confirmed" | "inferred" | "unknown"; at?: string }>>;
}

export interface ProfileConstraints {
  /** Host countries the student would study or work in (ISO codes). Empty = anywhere. */
  destinations?: string[];
  fullFundingOnly?: boolean;
  noApplicationFees?: boolean;
  mode?: "any" | "online" | "in-person";
}

export type AccountConsentKey = "personalise" | "aiProfile" | "anonImprove" | "reminders" | "documents" | "digest";
export interface AccountConsent {
  on: boolean;
  since: number | null;
  version: string;
}

export interface CookieConsent {
  version: string;
  decidedAt: number;
  region: "default" | "tcf";
  variant: "banner" | "preference-centre" | "tcf-banner" | "settings";
  analytics: boolean;
  personalisation: boolean;
  advertising: boolean;
  marketing: boolean;
  /** TCF legitimate-interest objections (purpose ids). */
  objections: string[];
}

export interface ConsentLogEntry {
  at: number;
  layer: "cookie" | "account";
  key: string;
  action: "accepted" | "rejected" | "turned-on" | "turned-off" | "agreed" | "withdrawn";
  version: string;
  region: string;
  variant: string;
}

export interface Draft {
  text: string;
  answers: string[]; // the 3 personal answers the AI asked for first
  aiChars: number; // characters that came from AI suggestions (honest authorship meter)
  updatedAt: number;
  savedAt: number | null; // "Use this draft" saves; submission happens on the official portal
  feedback?: "up" | "down";
  /** Optional (Workspace): the one-line reason after thumbs up/down (19.1). */
  feedbackNote?: string;
}

/** Letter layout details (formal letter: sender institution block, recipient block). */export interface LetterDetails {
  inUniversity: boolean;
  /** The student's (and usually the referee's) university, or the referee's school/organisation. */
  university: string;
  department: string;
  universityAddress: string;
  /** Who the letter goes to: the school or scholarship. */
  recipient: string;
  recipientAddress: string;
  /** Leave the top of the page blank so the referee prints on their own official letterhead paper. */
  blankLetterhead: boolean;
  /** The official letterhead from the library (src/data/letterheads.ts or admin-added). */
  letterheadId?: string;
  /** The full letterhead as it was applied (kept with the letter so it renders offline and on any device). */
  letterhead?: Letterhead;
}

export interface LetterDraft {
  id: string;
  template: "academic" | "leadership" | "employer";
  refereeName: string;
  refereeEmail: string;
  answers: string[]; // 6 guided questions
  text: string;
  versions: Array<{ at: number; by: "you" | "referee" | "ai"; label: string; text: string }>;
  share: { link: string; expiresAt: number; canEdit: boolean; status: "not-opened" | "opened" | "changes" | "signed"; revoked: boolean; note?: string | null; emailedAt?: number | null } | null;
  /** Optional (Workspace): the application this letter is for. */
  appId?: string;
  createdAt?: number;
  updatedAt?: number;
  /** Optional: formal letter details (university, recipient, addresses). */
  details?: LetterDetails;
  /** Optional (Workspace): where the builder was left (template → details → 6 questions → draft). */
  stage?: "template" | "details" | "questions" | "draft";
  step?: number;
}

export type AppStatus = "saved" | "in-progress" | "submitted" | "decision";

export interface Application {
  id: string;
  oppId: string;
  status: AppStatus;
  createdAt: number;
  updatedAt: number;
  /** requirement type → user confirmed they have it / checked a "verify" item. */
  checklist: Record<string, boolean>;
  statement: Draft | null;
  letterIds: string[];
  submittedAt: number | null;
  csat: number | null;
  /** Optional (Workspace): requirement doc key → Vault doc id attached to this application. */
  attachments?: Record<string, string>;
}

export interface VaultDoc {
  id: string;
  name: string;
  type: string; // document type key
  size: number;
  mime: string;
  addedAt: number;
  note?: string; // e.g. "auto-cropped", "front and back"
  usedIn: Array<{ appId: string; at: number }>;
  /** Optional (Vault): a real file for this doc is stored in IndexedDB (seeded samples have none). */
  hasFile?: boolean;
}

/** Optional (Vault): deletion and attachment events, kept on this device (n19: hard delete is logged). */
export interface VaultLogEntry {
  at: number;
  action: "added" | "attached" | "detached" | "deleted" | "restored" | "hard-deleted";
  doc: string; // document name
  appId?: string;
}

export interface Notice {
  id: string;
  at: number;
  kind: "deadline" | "match" | "nudge" | "security" | "system";
  title: string;
  body: string;
  href?: string;
  read: boolean;
}

export interface Routine {
  id: string;
  if: string;
  then: string;
  on: boolean;
}

export interface Device {
  id: string;
  name: string;
  where: string;
  lastActive: number;
  current: boolean;
}

/** Me › Privacy › Raise a privacy complaint (Account workstream). */
export interface PrivacyComplaint {
  id: string; // PC-xxxx
  at: number;
  topic: string;
  text: string;
  status: "received" | "in-review" | "resolved";
  dueAt: number;
}

/** CV builder (Tools › CV). One CV per person, synced. */
export interface CvRole {
  id: string;
  role: string;
  org: string;
  dates: string;
  notes: string;
  bullets: string[];
}
export interface CvDoc {
  name: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  education: Array<{ id: string; school: string; course: string; dates: string; detail: string }>;
  roles: CvRole[];
  awards: string;
  skills: string;
  languages: string;
  updatedAt: number;
}

export interface State {
  v: 2;
  user: User | null;
  profile: Profile;
  consents: Record<AccountConsentKey, AccountConsent>;
  cookieConsent: CookieConsent | null;
  consentLog: ConsentLogEntry[];
  saved: string[];
  hidden: string[]; // hidden warning listings
  applications: Application[];
  letters: LetterDraft[];
  vault: VaultDoc[];
  notices: Notice[];
  routines: Routine[];
  notifications: { push: boolean; digest: boolean; quietHours: { on: boolean; from: string; to: string } };
  security: { devices: Device[]; passkey: boolean; appLock: boolean; alerts: Array<{ id: string; at: number; kind: "login" | "blocked"; where: string; resolved: boolean }> };
  settings: { theme: ThemePref; motion: MotionPref; haptics: boolean; dataSaver: boolean; textScale: 1 | 1.1 | 1.2 };
  plan: { tier: Plan; cycle: "monthly" | "yearly"; renewsAt: number | null; cancelAt: number | null; receipts: Array<{ id: string; at: number; amount: string; method: string }>; aiDraftsUsed: number; source?: string | null; trialUsed?: boolean };
  deletion: { requestedAt: number; graceEndsAt: number } | null;
  feedback: { npsAskedAt: number | null; npsScore?: number | null };
  /** Demo controls (Admin): simulate email-quota states and maintenance. */
  admin: { emailQuota: EmailQuotaState; maintenance: boolean };
  /** Once per device. */
  seenColdOpen: boolean;
  recentSearches: string[];
  /** Optional (Account workstream): privacy complaints raised from Me › Privacy. */
  complaints?: PrivacyComplaint[];
  /** Optional (Account workstream): the last "Download my data" export prepared. */
  dataExport?: { scope: "all" | "profile"; readyAt: number } | null;
  /** Optional (Vault workstream): document events on this device. */
  vaultLog?: VaultLogEntry[];
  /** Optional (Referrals): your invite code, who invited you, and confirmed sign-ups (demo: counted on this device). */
  referral?: { code: string; referredBy?: string; confirmed: number };
  /** Optional (Letters): letterheads added by the team in /admin/letterheads (demo: this browser). */
  letterheads?: Letterhead[];
  /** Optional (Letters): universities students asked for that aren't in the library yet. */
  letterheadRequests?: Array<{ id: string; name: string; at: number; count: number }>;
  /** Optional (Tools): the CV builder. */
  cv?: CvDoc;
}

const emptyConsent = (version: string): AccountConsent => ({ on: false, since: null, version });

export const defaultProfile: Profile = {
  country: "",
  countrySource: "manual",
  phone: "",
  level: "",
  isAdult: null,
  dob: null,
  guardian: null,
  course: "",
  yearOfStudy: "",
  institution: "",
  fields: [],
  cgpa: null,
  exams: {},
  onboardingStep: 0,
  onboarded: false,
  skipped: [],
};

export const defaultState: State = {
  v: 2,
  user: null,
  profile: defaultProfile,
  consents: {
    personalise: emptyConsent(POLICY.privacy),
    aiProfile: emptyConsent(POLICY.privacy),
    anonImprove: emptyConsent(POLICY.privacy),
    reminders: emptyConsent(POLICY.privacy),
    documents: emptyConsent(POLICY.consentCard),
    digest: emptyConsent(POLICY.privacy),
  },
  cookieConsent: null,
  consentLog: [],
  saved: [],
  hidden: [],
  applications: [],
  letters: [],
  vault: [],
  notices: [],
  routines: [
    { id: "r1", if: "Deadline in 7 days", then: "Remind me at 7 pm and open the draft", on: true },
    { id: "r2", if: "New 90%+ match", then: "Notify me once a day, never at night", on: true },
    { id: "r3", if: "Missing document", then: "Nudge me on Saturday morning", on: false },
  ],
  notifications: { push: false, digest: false, quietHours: { on: true, from: "22:00", to: "07:00" } },
  security: { devices: [], passkey: false, appLock: false, alerts: [] },
  settings: { theme: "system", motion: "system", haptics: true, dataSaver: false, textScale: 1 },
  plan: { tier: "free", cycle: "monthly", renewsAt: null, cancelAt: null, receipts: [], aiDraftsUsed: 0 },
  deletion: null,
  feedback: { npsAskedAt: null },
  admin: { emailQuota: "ok", maintenance: false },
  seenColdOpen: false,
  recentSearches: [],
};

const KEY = "pv:state:v2";
let state: State = defaultState;
let loaded = false;
const listeners = new Set<() => void>();

function merge(parsed: Partial<State>): State {
  return {
    ...defaultState,
    ...parsed,
    profile: { ...defaultProfile, ...(parsed.profile ?? {}) },
    consents: { ...defaultState.consents, ...(parsed.consents ?? {}) },
    notifications: { ...defaultState.notifications, ...(parsed.notifications ?? {}) },
    security: { ...defaultState.security, ...(parsed.security ?? {}) },
    settings: { ...defaultState.settings, ...(parsed.settings ?? {}) },
    plan: { ...defaultState.plan, ...(parsed.plan ?? {}) },
    admin: { ...defaultState.admin, ...(parsed.admin ?? {}) },
    feedback: { ...defaultState.feedback, ...(parsed.feedback ?? {}) },
  };
}

function load(): State {
  if (loaded || typeof window === "undefined") return state;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) state = merge(JSON.parse(raw) as Partial<State>);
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

/** Replace the whole state (used by Admin → demo tools). */
export function replaceState(next: State): void {
  state = merge(next);
  loaded = true;
  persist();
  listeners.forEach((l) => l());
}

export function resetState(): void {
  replaceState({ ...defaultState, settings: getState().settings, cookieConsent: getState().cookieConsent });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Listen to every store change outside React (used by the server sync). */
export const subscribeStore = subscribe;

/**
 * Subscribe to a slice of the store. The selector MUST return a stable
 * reference for unchanged data (select raw slices; derive with useMemo).
 * Define selectors at module scope, e.g. `const selUser = (s: State) => s.user`.
 */
export function useStore<T>(selector: (s: State) => T): T {
  const get = useCallback(() => selector(load()), [selector]);
  const getServer = useCallback(() => selector(defaultState), [selector]);
  return useSyncExternalStore(subscribe, get, getServer);
}

/** False during SSR and hydration, true afterwards (avoid flashing signed-out UI). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export const uid = (p = "id") => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

export async function hashPassword(pw: string): Promise<string> {
  const data = new TextEncoder().encode(`providia-demo:${pw}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function region(s: State): string {
  return s.profile.country || "unknown";
}

/* ---------- Common actions ---------- */

export const actions = {
  toggleSaved(oppId: string) {
    if (!getState().saved.includes(oppId)) {
      track("save_scholarship");
      trackProduct("scholarship_saved");
    }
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
    track("start_application");
    trackProduct("application_started");
    setState((s) => ({
      ...s,
      saved: s.saved.includes(oppId) ? s.saved : [oppId, ...s.saved],
      applications: [
        { id, oppId, status: "in-progress", createdAt: now, updatedAt: now, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null },
        ...s.applications,
      ],
    }));
    return id;
  },
  updateApplication(id: string, patch: (a: Application) => Application) {
    const before = getState().applications.find((a) => a.id === id);
    if (before && before.status !== "submitted" && patch(before).status === "submitted") trackProduct("application_submitted");
    setState((s) => ({
      ...s,
      applications: s.applications.map((a) => (a.id === id ? { ...patch(a), updatedAt: Date.now() } : a)),
    }));
  },
  /** Account-layer consent (the person). Logged with timestamp, policy version, region and UI variant. */
  setAccountConsent(key: AccountConsentKey, on: boolean, variant: string) {
    setState((s) => {
      const version = s.consents[key].version;
      return {
        ...s,
        consents: { ...s.consents, [key]: { on, since: on ? Date.now() : null, version } },
        consentLog: [
          { at: Date.now(), layer: "account" as const, key, action: on ? ("turned-on" as const) : ("turned-off" as const), version, region: region(s), variant },
          ...s.consentLog,
        ].slice(0, 100),
      };
    });
  },
  /** Cookie-layer consent (the device). */
  setCookieConsent(c: Omit<CookieConsent, "version" | "decidedAt">) {
    setState((s) => {
      const now = Date.now();
      const entries: ConsentLogEntry[] = (["analytics", "personalisation", "advertising", "marketing"] as const).map((k) => ({
        at: now,
        layer: "cookie",
        key: k,
        action: c[k] ? "accepted" : "rejected",
        version: POLICY.cookies,
        region: c.region,
        variant: c.variant,
      }));
      return { ...s, cookieConsent: { ...c, version: POLICY.cookies, decidedAt: now }, consentLog: [...entries, ...s.consentLog].slice(0, 100) };
    });
  },
  logConsent(e: Omit<ConsentLogEntry, "at" | "region">) {
    setState((s) => ({ ...s, consentLog: [{ ...e, at: Date.now(), region: region(s) }, ...s.consentLog].slice(0, 100) }));
  },
  /** Signs out of this device and ends the server session too. */
  signOut() {
    setState((s) => ({ ...s, user: null }));
    void import("@/lib/supabase/client").then(({ supabase }) => supabase()?.auth.signOut()).catch(() => {});
  },
  notify(n: Omit<Notice, "id" | "at" | "read">) {
    setState((s) => ({ ...s, notices: [{ ...n, id: uid("n"), at: Date.now(), read: false }, ...s.notices].slice(0, 40) }));
  },
};
