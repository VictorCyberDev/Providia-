"use client";
import { trackProduct } from "@/lib/product-events";
import { getState, setState, subscribeStore, type State } from "@/lib/store";
import { authHeader, supabase } from "@/lib/supabase/client";
import { contextPayload, hydrateFromServer, mergeRemoteProfile, type ServerProfileRow } from "@/lib/profile-context";

/**
 * Keeps each signed-in person's data in Supabase (table user_state, one private row per user), so it
 * follows them to any device and survives a cleared browser.
 * - On sign-in: the newer copy wins (server vs this device), then every change is saved ~1.5 s later.
 * - Device-only things (theme, cookie choice, the cached document files) stay on the device.
 * - The plan (Free/Plus) always comes from the server and is never uploaded from the device.
 */
const SYNCED = ["profile", "consents", "consentLog", "saved", "hidden", "applications", "letters", "vault", "vaultLog", "notices", "routines", "notifications", "recentSearches", "complaints", "feedback", "deletion", "cv"] as const;
type Synced = Pick<State, (typeof SYNCED)[number]>;

const pick = (s: State): Synced => Object.fromEntries(SYNCED.map((k) => [k, s[k]])) as Synced;
const metaKey = (uid: string) => `pv:sync:${uid}`;
const readMeta = (uid: string): { localAt: number } => {
  try {
    return JSON.parse(localStorage.getItem(metaKey(uid)) || "{}") as { localAt: number };
  } catch {
    return { localAt: 0 };
  }
};
const writeMeta = (uid: string, localAt: number) => {
  try {
    localStorage.setItem(metaKey(uid), JSON.stringify({ localAt }));
  } catch {
    /* private mode */
  }
};

let readyFor: string | null = null;
let starting: string | null = null;
let session: { id: string; email: string } | null = null;
let lastSent = "";
let lastContextSent = "";
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

async function push(uid: string) {
  const sb = supabase();
  if (!sb || readyFor !== uid) return;
  const state = pick(getState());
  const json = JSON.stringify(state);
  if (json === lastSent) return;
  const at = new Date().toISOString();
  const { error } = await sb.from("user_state").upsert({ user_id: uid, state, updated_at: at });
  if (!error) {
    lastSent = json;
    writeMeta(uid, Date.parse(at));
  }
  await pushContext(uid);
}

/**
 * Mirror the location facts to the server row (profile_apply_context). The server applies the merge rule, so a stale
 * device or an IP hint can never replace a confirmed fact. Failure is harmless: the user_state copy still syncs.
 */
async function pushContext(uid: string) {
  const sb = supabase();
  if (!sb || readyFor !== uid) return;
  const payload = contextPayload(getState().profile);
  const json = JSON.stringify(payload);
  if (!payload || json === lastContextSent) return;
  const { error } = await sb.rpc("profile_apply_context", { p: payload });
  if (!error) lastContextSent = json;
}

/** Bring the server-side facts onto this device (new device, or a sign-up that finished in another tab). */
async function pullContext(uid: string) {
  const sb = supabase();
  if (!sb) return;
  const { data } = await sb.from("profiles").select("country, level, education_country, residence_country, citizenship_countries, destination_countries, location_provenance").eq("id", uid).maybeSingle();
  if (data) setState((s) => ({ ...s, profile: hydrateFromServer(s.profile, data as ServerProfileRow) }));
}

/** Applies the server plan to the app (Plus only if the server says so). */
export async function refreshPlan() {
  const sb = supabase();
  if (!sb || !session) return;
  const { data, error } = await sb.rpc("my_plan");
  if (error || !data) return;
  const p = data as { plus: boolean; plusUntil: string | null; source: string | null; trialUsed?: boolean };
  if (p.plus && getState().plan.tier !== "plus") trackProduct("plus_started", { source: String(p.source ?? "unknown").slice(0, 20) });
  setState((s) => ({
    ...s,
    plan: { ...s.plan, source: p.plus ? p.source : null, trialUsed: Boolean(p.trialUsed), tier: p.plus ? "plus" : "free", renewsAt: p.plus && p.plusUntil ? Date.parse(p.plusUntil) : null, cancelAt: p.plus && p.source === "referral" && p.plusUntil ? Date.parse(p.plusUntil) : s.plan.cancelAt },
  }));
}

/** Starts the one-time 7-day Plus trial (the server checks it hasn't been used). */
/** Start the one-time 7-day trial. The server checks the account and the network (/api/plus/trial). */
export async function startPlusTrial(): Promise<{ ok: boolean; reason?: string }> {
  const sb = supabase();
  if (!sb || !session) return { ok: false, reason: "signed-out" };
  const res = await fetch("/api/plus/trial", { method: "POST", headers: await authHeader(), cache: "no-store" }).catch(() => null);
  const r = ((await res?.json().catch(() => null)) as { ok: boolean; reason?: string } | null) ?? { ok: false, reason: "error" };
  if (r.ok) await refreshPlan();
  return r;
}

async function begin(uid: string) {
  const sb = supabase();
  if (!sb || readyFor === uid || starting === uid) return;
  starting = uid;
  readyFor = null;
  const { data, error } = await sb.from("user_state").select("state, updated_at").eq("user_id", uid).maybeSingle();
  if (error) {
    starting = null;
    return;
  }
  const meta = readMeta(uid);
  const serverAt = data ? Date.parse(data.updated_at as string) : 0;
  if (data && serverAt >= (meta.localAt || 0)) {
    // The server copy is newer (or this device has never synced): take it.
    const remote = data.state as Partial<Synced>;
    setState((s) => ({ ...s, ...remote, profile: mergeRemoteProfile(s.profile, remote.profile) }));
    writeMeta(uid, serverAt);
    lastSent = JSON.stringify(pick(getState()));
    readyFor = uid;
  } else {
    readyFor = uid;
    lastSent = "";
    await push(uid);
  }
  starting = null;
  await pullContext(uid).catch(() => {});
  await pushContext(uid).catch(() => {});
  await refreshPlan();
  // A deletion requested on any device shows here too (the server record is the truth).
  const { data: del } = await sb.from("account_deletions").select("requested_at, purge_after").eq("user_id", uid).maybeSingle();
  setState((s) => ({ ...s, deletion: del ? { requestedAt: Date.parse(del.requested_at as string), graceEndsAt: Date.parse(del.purge_after as string) } : null }));
  void import("@/services/supabase/storage").then((m) => m.flushPendingUploads()).catch(() => {});
}

/** Only sync when the device's store belongs to the signed-in account (never upload someone else's data). */
function check() {
  const local = getState().user?.email?.toLowerCase();
  if (!session || !local || local !== session.email) {
    if (!session) readyFor = null;
    return;
  }
  if (readyFor !== session.id) {
    void begin(session.id);
    return;
  }
  const json = JSON.stringify(pick(getState()));
  if (json === lastSent) return;
  writeMeta(session.id, Date.now());
  if (timer) clearTimeout(timer);
  const uid = session.id;
  timer = setTimeout(() => void push(uid), 1500);
}

export function startSync() {
  const sb = supabase();
  if (!sb || started) return;
  started = true;
  const setSession = (u: { id: string; email?: string | null } | null | undefined) => {
    session = u?.email ? { id: u.id, email: u.email.toLowerCase() } : null;
    check();
  };
  void sb.auth.getSession().then(({ data }) => setSession(data.session?.user));
  sb.auth.onAuthStateChange((_ev, s) => setSession(s?.user));
  subscribeStore(check);
  // Save before the tab closes, and pick up plan changes (e.g. Plus earned through invites) on return.
  window.addEventListener("pagehide", () => session && readyFor === session.id && void push(session.id));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshPlan();
  });
}
