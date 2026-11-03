/**
 * Feature flags for the context-intelligence rollout. Never hard-coded on or off in code paths:
 * every flag reads an environment variable (NEXT_PUBLIC_ so the client can read it) and has an explicit default.
 *
 * Rollout (docs/context-engine-rollout.md): internal/admin -> test accounts -> limited cohort -> broader -> everyone.
 * NEXT_PUBLIC_FLAG_<NAME> accepts: "1"/"on" (everyone), "0"/"off" (nobody), "internal" (admin + test accounts only),
 * or "pct:<0-100>" (stable hash cohort of the account id).
 */
export const FLAG_NAMES = ["CONTEXT_ENGINE_V1", "LOCAL_REQUIREMENTS_V1", "SMART_ACTIONS_V1", "VISUAL_OPPORTUNITIES_V1", "SMART_HOME_V1", "TRANSCRIPT_ASSISTANT_V1", "NEW_ONBOARDING_V1"] as const;
export type FlagName = (typeof FLAG_NAMES)[number];

/** Safe defaults: the context read-model and shadow comparison are inert; every user-visible change starts off. */
export const FLAG_DEFAULTS: Record<FlagName, string> = {
  CONTEXT_ENGINE_V1: "on",
  LOCAL_REQUIREMENTS_V1: "off",
  SMART_ACTIONS_V1: "off",
  VISUAL_OPPORTUNITIES_V1: "off",
  SMART_HOME_V1: "off",
  TRANSCRIPT_ASSISTANT_V1: "off",
  NEW_ONBOARDING_V1: "off",
};

// Next only inlines NEXT_PUBLIC_* when referenced statically, so each flag is listed literally.
const RAW: Record<FlagName, string | undefined> = {
  CONTEXT_ENGINE_V1: process.env.NEXT_PUBLIC_FLAG_CONTEXT_ENGINE_V1,
  LOCAL_REQUIREMENTS_V1: process.env.NEXT_PUBLIC_FLAG_LOCAL_REQUIREMENTS_V1,
  SMART_ACTIONS_V1: process.env.NEXT_PUBLIC_FLAG_SMART_ACTIONS_V1,
  VISUAL_OPPORTUNITIES_V1: process.env.NEXT_PUBLIC_FLAG_VISUAL_OPPORTUNITIES_V1,
  SMART_HOME_V1: process.env.NEXT_PUBLIC_FLAG_SMART_HOME_V1,
  TRANSCRIPT_ASSISTANT_V1: process.env.NEXT_PUBLIC_FLAG_TRANSCRIPT_ASSISTANT_V1,
  NEW_ONBOARDING_V1: process.env.NEXT_PUBLIC_FLAG_NEW_ONBOARDING_V1,
};

export interface FlagSubject {
  /** Stable account id, used only to bucket a percentage rollout. */
  id?: string | null;
  /** Admin or a listed test account. */
  internal?: boolean;
}

function bucket(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 100;
}

/** Pure evaluation of a raw flag value, exported for tests. */
export function evaluateFlag(raw: string | undefined, subject: FlagSubject = {}): boolean {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "1" || v === "on" || v === "true") return true;
  if (v === "0" || v === "off" || v === "false" || v === "") return false;
  if (v === "internal") return Boolean(subject.internal);
  const m = v.match(/^pct:(\d{1,3})$/);
  if (m) return subject.internal === true || (subject.id ? bucket(subject.id) < Math.min(100, Number(m[1])) : false);
  return false;
}

/**
 * "Internal" = an admin account (the /api/admin/me check). Cached on the device after the first answer so every screen reads the
 * SAME value synchronously and navigation cannot flip between screens. Cleared when the answer is "not admin" or on sign-out.
 */
const INTERNAL_KEY = "pv:internal:v1";
const subs = new Set<() => void>();
export function internalCached(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(INTERNAL_KEY) === "1";
  } catch {
    return false;
  }
}
export function setInternalCached(v: boolean): void {
  try {
    const was = internalCached();
    if (v) window.localStorage.setItem(INTERNAL_KEY, "1");
    else window.localStorage.removeItem(INTERNAL_KEY);
    if (was !== v) subs.forEach((f) => f());
  } catch {
    /* ignore */
  }
}
export const subscribeInternal = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function flag(name: FlagName, subject: FlagSubject = {}): boolean {
  return evaluateFlag(RAW[name] ?? FLAG_DEFAULTS[name], { ...subject, internal: subject.internal ?? internalCached() });
}
