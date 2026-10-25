import { FUNNEL_KINDS, type FunnelKind } from "./activation";

/**
 * First-party attribution (M23). One referred account carries ONE attribution (referrer, link, moment, channel, campaign)
 * from the invite click to every later funnel event. The only browser state is the existing strictly-necessary `pv_ref`
 * cookie holding the invite code for 30 days. No third-party tracker, no fingerprint, no visitor id, no cross-site identifier.
 */
export const REF_COOKIE = "pv_ref";
export const REF_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/** A tracked link code is 10 lowercase letters/digits; a member's own profile code is 8 hex characters (legacy links). */
export const LINK_CODE = /^[a-z0-9]{10}$/;
export const PROFILE_CODE = /^[a-f0-9]{8}$/;

export const normaliseCode = (raw: string | null | undefined): string => (raw ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
export const isInviteCode = (code: string): boolean => LINK_CODE.test(code) || PROFILE_CODE.test(code);

/** Channels a member can label a link with. A closed list keeps the data clean and keeps free text out of analytics. */
export const CHANNELS = ["whatsapp", "telegram", "x", "instagram", "tiktok", "facebook", "linkedin", "email", "sms", "campus_group", "classroom", "direct", "share", "campus"] as const;
export type Channel = (typeof CHANNELS)[number];
export const isChannel = (v: unknown): v is Channel => typeof v === "string" && (CHANNELS as readonly string[]).includes(v);
export const CAMPAIGN = /^[a-z0-9_-]{0,60}$/;

export const inviteUrl = (origin: string, code: string): string => `${origin.replace(/\/$/, "")}/join/${encodeURIComponent(code)}`;
export const shareUrl = (origin: string, token: string): string => `${origin.replace(/\/$/, "")}/join/share/${encodeURIComponent(token)}`;

export interface FunnelEvent {
  referredId: string;
  referrerId: string;
  linkId: string | null;
  channel: string;
  campaign: string;
  moment: string;
  kind: FunnelKind;
  detail: string;
  at: string;
}

/**
 * Attribution survives iff every event of one referred account agrees on referrer, link, moment, channel and campaign,
 * the account has exactly one signup event, nothing precedes the signup, and the stage order is respected.
 * Used by tests and by the integrity report: a ledger that fails this is a bug, never "noise".
 */
export function attributionIntact(events: readonly FunnelEvent[]): { intact: boolean; problems: string[] } {
  const problems: string[] = [];
  if (!events.length) return { intact: true, problems };
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  const first = sorted[0]!;
  for (const e of sorted) {
    if (!(FUNNEL_KINDS as readonly string[]).includes(e.kind)) problems.push(`unknown kind ${e.kind}`);
    for (const k of ["referredId", "referrerId", "linkId", "channel", "campaign", "moment"] as const) if (e[k] !== first[k]) problems.push(`${k} changed at ${e.kind}`);
  }
  const signups = sorted.filter((e) => e.kind === "signup");
  if (signups.length !== 1) problems.push(`expected one signup event, found ${signups.length}`);
  else if (sorted[0]!.kind !== "signup") problems.push("an event precedes the signup");
  const at = (k: FunnelKind) => sorted.find((e) => e.kind === k)?.at;
  if (at("activated") && !at("email_confirmed")) problems.push("activated without a confirmed email");
  if (at("outcome") && !at("activated")) problems.push("outcome recorded for an account that never activated");
  const act = at("activated"), conf = at("email_confirmed");
  if (act && conf && act < conf) problems.push("activated before the email was confirmed");
  return { intact: problems.length === 0, problems };
}

/** First-touch rule: an account keeps the inviter it was first attributed to. A later code never overwrites it. */
export const firstTouch = <T>(existing: T | null | undefined, incoming: T): T => (existing ?? incoming);
