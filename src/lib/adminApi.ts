"use client";
import { useCallback, useEffect, useState } from "react";
import { authHeader } from "@/lib/supabase/client";

/** Admin API client. `state` is "offline" when Supabase isn't configured (local builds). */
export function useAdmin<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "offline" | "error">("loading");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let off = false;
    void (async () => {
      const res = await fetch(path, { headers: await authHeader(), cache: "no-store" }).catch(() => null);
      if (off) return;
      if (!res) return setState("error");
      if (res.status === 503) return setState("offline");
      if (!res.ok) return setState("error");
      setData((await res.json()) as T);
      setState("ready");
    })();
    return () => {
      off = true;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, state, reload };
}

export async function adminPost(path: string, body: unknown): Promise<boolean> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(body) }).catch(() => null);
  return !!res?.ok;
}

export interface AdminSummary {
  people: { total: number; new7: number; active7: number; plus: number; plusAccess: number; realActivePayers: number; plusBySource: Record<string, number>; referrals: number; acquisition: { recorded: number; unknown: number; byChannel: Record<string, number> } };
  usage: { aiToday: number; lettersThisMonth: number; draftsThisMonth: number; features: Record<string, number>; shares: number; signed: number; emails7: Record<string, number> };
  inbox: { last7: number; recent: Array<{ id: number; kind: string; body: string; reference: string | null; email: string | null; created_at: string }> };
  errors: {
    last24: number;
    recent: Array<{ id: number; at: string; source: string; message: string; path: string | null; deploymentId: string | null; gitSha: string | null }>;
  };
  collector: { posts: number; queued: number; live: number; statuses: Record<string, number>; changedAt: string | null; deployedAt: string | null };
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  country: string;
  level: string;
  institution: string;
  method: string;
  createdAt: string;
  lastSignIn: string | null;
  plus: boolean;
  plusUntil: string | null;
  plusSource: string | null;
  entitlementStatus: "active" | "expired" | "none";
  personallyPaid: boolean;
  realActivePayer: boolean;
  verifiedRevenueMinor: Record<string, number>;
  admin: boolean;
}

export const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
};
