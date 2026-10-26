"use client";
import { SITE_URL } from "@/lib/config";
import { authHeader } from "@/lib/supabase/client";
import { getState, setState } from "@/lib/store";

/**
 * Referral programme. Friends who sign up with your link and confirm their email count towards a goal;
 * reaching it unlocks Providia Plus automatically. The goal itself is private: it lives server-side
 * (supabase: private.settings → referral_goal) and the app only ever receives a count and a stage 0–5.
 */
export const STAGES = [
  { title: "Share your link", body: "Send it to classmates, friends and your study groups." },
  { title: "First friends in", body: "Nice start. Keep sharing." },
  { title: "Building momentum", body: "Your invites are working." },
  { title: "Well on your way", body: "Plenty of friends have joined through you." },
  { title: "Almost there", body: "Just a little further to unlock Plus." },
  { title: "Plus unlocked", body: "Providia Plus is yours, free. We’ve switched it on." },
];

/** Local fallback when there is no server account yet (count 0). Real stages come from the server. */
const DEMO_STEPS = [1, 3, 6, 9, 12];

export function demoStage(confirmed: number) {
  let stage = 0;
  DEMO_STEPS.forEach((n, i) => {
    if (confirmed >= n) stage = i + 1;
  });
  return stage;
}

const newCode = () => Math.random().toString(36).slice(2, 10);

/** Your invite code, created on first use. */
export function ensureReferral() {
  const s = getState();
  if (s.referral?.code) return s.referral;
  const referral = { code: newCode(), confirmed: 0, ...(s.referral?.referredBy ? { referredBy: s.referral.referredBy } : {}) };
  setState((x) => ({ ...x, referral }));
  return referral;
}

export const inviteLink = (code: string) => `${typeof window !== "undefined" ? window.location.origin : SITE_URL}/join/${code}`;

/** Remember the code someone arrived with (from /join/<code> → ?ref=, or the pv_ref cookie). */
export function rememberReferrer(code: string | null | undefined) {
  const c = (code ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
  if (!c) return;
  setState((x) => (x.referral?.referredBy || x.referral?.code === c ? x : { ...x, referral: { code: x.referral?.code ?? "", confirmed: x.referral?.confirmed ?? 0, referredBy: c } }));
}

export function referrerFromCookie() {
  if (typeof document === "undefined") return null;
  return document.cookie.match(/(?:^|; )pv_ref=([a-z0-9]+)/)?.[1] ?? null;
}

/**
 * Tracked invite links (M23, additive). Labelling a link with where you share it lets Providia tell which invites led to real use, with no
 * third-party tracker. The label is a closed list; the server creates the link for the signed-in member (signed out: null, and the plain
 * invite link above keeps working).
 */
export const INVITE_CHANNELS = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "telegram", label: "Telegram" },
  { id: "x", label: "X" },
  { id: "instagram", label: "Instagram" },
  { id: "campus_group", label: "Campus group" },
  { id: "classroom", label: "Classroom" },
  { id: "email", label: "Email" },
  { id: "direct", label: "Other" },
] as const;
export type InviteChannel = (typeof INVITE_CHANNELS)[number]["id"];

export async function fetchTrackedInvite(channel: InviteChannel, moment: string = "general"): Promise<string | null> {
  const headers = await authHeader();
  if (!headers.Authorization) return null;
  try {
    const res = await fetch("/api/partners/referral/links", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ channel, moment }) });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: unknown };
    return typeof data.url === "string" ? data.url : null;
  } catch {
    return null;
  }
}
