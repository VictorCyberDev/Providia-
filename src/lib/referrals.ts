"use client";
import { DEMO_MODE, SITE_URL } from "@/lib/config";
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

/** Demo only: small stage steps so the tracker can be tried on one device. Production stages come from the server. */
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

/** Demo: pretend a friend joined and confirmed their email. */
export function demoFriendJoined() {
  if (!DEMO_MODE) return;
  setState((x) => {
    const r = x.referral ?? { code: newCode(), confirmed: 0 };
    const confirmed = r.confirmed + 1;
    const unlocked = demoStage(confirmed) === 5 && x.plan.tier !== "plus";
    return {
      ...x,
      referral: { ...r, confirmed },
      plan: unlocked ? { ...x.plan, tier: "plus", renewsAt: Date.now() + 365 * 86_400_000, cancelAt: null } : x.plan,
    };
  });
}
