"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Letterhead } from "@/data/letterheads";
import { getState, setState, uid, useStore, type State } from "@/lib/store";

/** Without Supabase (local development and tests), team edits live in this browser's store. */
const localCustom = (): Letterhead[] => (supabase() ? [] : (getState().letterheads ?? []));
const selCustom = (s: State) => s.letterheads;
import { supabase } from "@/lib/supabase/client";

/**
 * The letterhead library comes from /api/letterheads, which serves it to Plus members (and admins) only,
 * so it isn't shipped to every browser. It's fetched once per page load and again when the plan changes.
 * Students' "my university isn't listed" requests and the team's edits go to the server too.
 */
let library: Letterhead[] = [];
let loadedFor: string | null = null;
let loading: Promise<void> | null = null;
let requests: Array<{ id: string; name: string; at: number; count: number }> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

async function authHeader(): Promise<Record<string, string>> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

function load(key: string) {
  if (loadedFor === key || loading) return;
  loading = (async () => {
    try {
      const res = await fetch("/api/letterheads", { headers: await authHeader(), cache: "no-store" });
      library = res.ok ? (((await res.json()) as { letterheads: Letterhead[] }).letterheads ?? []) : [];
      loadedFor = key;
      emit();
    } catch {
      /* offline: try again next time */
    } finally {
      loading = null;
    }
  })();
}

const selTier = (s: State) => s.plan.tier;
const selEmail = (s: State) => s.user?.email ?? "";

const EMPTY: Letterhead[] = [];

/**
 * The letterhead library: loaded only for Plus members (and on the admin pages, `{ admin: true }`,
 * where the server checks the admin list). Empty otherwise.
 */
export function useLetterheads(opts: { admin?: boolean } = {}): Letterhead[] {
  const tier = useStore(selTier);
  const email = useStore(selEmail);
  const custom = useStore(selCustom);
  // Plus gets the full library; Free gets the index (names and crests) and claims letterheads one at a time.
  const allowed = Boolean(email) || Boolean(opts.admin);
  useEffect(() => {
    if (allowed) load(`${email}|${tier}`);
  }, [email, tier, allowed]);
  const loadedLib = useSyncExternalStore(subscribe, () => library, () => library);
  const lib = allowed ? loadedLib : EMPTY;
  return useMemo(() => (!allowed ? EMPTY : supabase() ? lib : [...(custom ?? []), ...lib.filter((l) => !(custom ?? []).some((c) => c.id === l.id))]), [lib, custom, allowed]);
}

export function letterheadById(id: string | undefined): Letterhead | undefined {
  return id ? currentLetterheads().find((l) => l.id === id) : undefined;
}

/** A student asked for a university we don't have yet (counted on the server for the team). */
export function requestLetterhead(name: string) {
  const n = name.trim();
  if (!n) return;
  void supabase()?.rpc("request_letterhead", { p_name: n });
  setState((s) => {
    const list = s.letterheadRequests ?? [];
    const hit = list.find((r) => r.name.toLowerCase() === n.toLowerCase());
    return {
      ...s,
      letterheadRequests: hit ? list.map((r) => (r === hit ? { ...r, count: r.count + 1, at: Date.now() } : r)) : [{ id: uid("lhr"), name: n, at: Date.now(), count: 1 }, ...list],
    };
  });
}

const selRequests = (s: State) => s.letterheadRequests;

/** Requests from every student (admin view); falls back to this device's list without a server. */
export function useLetterheadRequests() {
  const local = useStore(selRequests) ?? [];
  const server = useSyncExternalStore(subscribe, () => requests, () => requests);
  useEffect(() => {
    if (requests !== null || !supabase()) return;
    void (async () => {
      const res = await fetch("/api/letterheads/requests", { headers: await authHeader(), cache: "no-store" }).catch(() => null);
      if (res?.ok) {
        requests = ((await res.json()) as { requests: typeof requests }).requests ?? [];
        emit();
      }
    })();
  }, []);
  return server ?? local;
}

/** Admin: add or correct a letterhead for everyone. */
export async function saveLetterhead(lh: Letterhead): Promise<boolean> {
  if (!supabase()) {
    setState((s) => {
      const list = s.letterheads ?? [];
      return {
        ...s,
        letterheads: list.some((l) => l.id === lh.id) ? list.map((l) => (l.id === lh.id ? lh : l)) : [lh, ...list],
        letterheadRequests: (s.letterheadRequests ?? []).filter((r) => r.name.toLowerCase() !== lh.institution.toLowerCase()),
      };
    });
    return true;
  }
  const res = await fetch("/api/letterheads", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(lh) }).catch(() => null);
  if (!res?.ok) return false;
  library = [lh, ...library.filter((l) => l.id !== lh.id)];
  if (requests) requests = requests.filter((r) => r.name.toLowerCase() !== lh.institution.toLowerCase());
  setState((s) => ({ ...s, letterheadRequests: (s.letterheadRequests ?? []).filter((r) => r.name.toLowerCase() !== lh.institution.toLowerCase()) }));
  emit();
  return true;
}

/** Admin: remove a team-added letterhead. */
export async function removeLetterhead(id: string): Promise<boolean> {
  if (!supabase()) {
    setState((s) => ({ ...s, letterheads: (s.letterheads ?? []).filter((l) => l.id !== id) }));
    return true;
  }
  const res = await fetch(`/api/letterheads?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: await authHeader() }).catch(() => null);
  if (!res?.ok) return false;
  library = library.filter((l) => l.id !== id);
  emit();
  return true;
}

/** The letterhead to show on a letter: the copy saved with it, else a full library entry. */
export function resolveLetterhead(details: { letterheadId?: string; letterhead?: Letterhead } | undefined, list: Letterhead[]): Letterhead | undefined {
  if (!details?.letterheadId) return undefined;
  if (details.letterhead && details.letterhead.id === details.letterheadId) return details.letterhead;
  const hit = list.find((l) => l.id === details.letterheadId);
  return hit && !hit.partial ? hit : undefined;
}

export type ClaimResult = { ok: true; letterhead: Letterhead; used?: number; limit?: number } | { ok: false; reason: string; used?: number; limit?: number };

/** Use an official letterhead on a letter (Free: counted, 3 letters a month). */
export async function claimLetterhead(id: string, letterId: string): Promise<ClaimResult> {
  const res = await fetch("/api/letterheads/claim", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ id, letterId }) }).catch(() => null);
  if (!res) return { ok: false, reason: "offline" };
  const b = (await res.json().catch(() => ({}))) as { letterhead?: Letterhead; reason?: string; used?: number; limit?: number };
  if (res.ok && b.letterhead) return { ok: true, letterhead: b.letterhead, used: b.used, limit: b.limit };
  return { ok: false, reason: b.reason ?? "error", used: b.used, limit: b.limit };
}

/** Free letterheads used this month (server count), refreshed after each claim. */
let quota: { used: number; limit: number } | null = null;
export function useLetterheadQuota(): { used: number; limit: number } | null {
  const q = useSyncExternalStore(subscribe, () => quota, () => quota);
  useEffect(() => {
    if (quota) return;
    const sb = supabase();
    if (!sb) return;
    void sb.rpc("my_letterhead_quota").then(({ data }) => {
      const d = data as { used?: number; limit?: number } | null;
      if (d) {
        quota = { used: Number(d.used ?? 0), limit: Number(d.limit ?? 3) };
        emit();
      }
    });
  }, []);
  return q;
}
export function setLetterheadQuota(used: number, limit = 3) {
  quota = { used, limit };
  emit();
}

/** For code outside React that needs the current list. */
export const currentLetterheads = () => [...localCustom(), ...library];
