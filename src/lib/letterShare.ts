"use client";
import { authHeader, supabase } from "@/lib/supabase/client";
import type { LetterDetails } from "@/lib/store";

/** Client for referee links (/api/letters/share). Needs a signed-in account; otherwise returns reason "offline"/"signed-out". */
export interface RemoteShare {
  link: string;
  status: "not-opened" | "opened" | "changes" | "signed";
  refereeText: string | null;
  note: string | null;
  signedAt: number | null;
  updatedAt: number;
  expiresAt: number;
  emailedAt: number | null;
  revoked: boolean;
}

export type ShareResult = { ok: true; share: RemoteShare } | { ok: false; reason: string; share?: RemoteShare };

export const shareLinksOn = () => !!supabase();

async function call(method: string, query: string, body?: unknown): Promise<ShareResult> {
  const res = await fetch(`/api/letters/share${query}`, {
    method,
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  }).catch(() => null);
  if (!res) return { ok: false, reason: "offline" };
  const b = (await res.json().catch(() => ({}))) as { share?: RemoteShare; reason?: string };
  return res.ok && b.share ? { ok: true, share: b.share } : { ok: false, reason: b.reason ?? "error", share: b.share };
}

export function createShare(input: { letterId: string; text: string; studentName: string; refereeName: string; refereeEmail?: string; details?: LetterDetails; date: number; email?: boolean }) {
  return call("POST", "", input);
}

export const fetchShare = (letterId: string) => call("GET", `?letterId=${encodeURIComponent(letterId)}`);
export const revokeShare = (letterId: string) => call("DELETE", `?letterId=${encodeURIComponent(letterId)}`);
