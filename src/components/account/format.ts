import type { AccountConsentKey } from "@/lib/store";

/** Display timezone per country, so the sample's "10:14" reads as local time. Unknown → browser local. */
const TZ: Record<string, string> = {
  NG: "Africa/Lagos",
  GH: "Africa/Accra",
  KE: "Africa/Nairobi",
  ZA: "Africa/Johannesburg",
  UG: "Africa/Kampala",
  TZ: "Africa/Dar_es_Salaam",
  RW: "Africa/Kigali",
  CM: "Africa/Douala",
  SN: "Africa/Dakar",
  EG: "Africa/Cairo",
  ET: "Africa/Addis_Ababa",
  ZM: "Africa/Lusaka",
  ZW: "Africa/Harare",
  GB: "Europe/London",
};

function parts(ts: number, country: string | undefined, opts: Intl.DateTimeFormatOptions) {
  const timeZone = country ? TZ[country] : undefined;
  const p = new Intl.DateTimeFormat("en-US", { ...opts, timeZone }).formatToParts(new Date(ts));
  const get = (t: Intl.DateTimeFormatPartTypes) => p.find((x) => x.type === t)?.value ?? "";
  return get;
}

/** "24 Sep 2026" */
export function fmtDate(ts: number, country?: string): string {
  const g = parts(ts, country, { day: "numeric", month: "short", year: "numeric" });
  return `${g("day")} ${g("month")} ${g("year")}`;
}

/** "24 Sep" */
export function fmtDay(ts: number, country?: string): string {
  const g = parts(ts, country, { day: "numeric", month: "short" });
  return `${g("day")} ${g("month")}`;
}

/** "24 Sep 2026, 10:14" (24-hour, as on the canvas). */
export function fmtDateTime(ts: number, country?: string): string {
  const g = parts(ts, country, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${g("day")} ${g("month")} ${g("year")}, ${g("hour")}:${g("minute")}`;
}

/** "7:42 am" */
export function fmtClock(ts: number, country?: string): string {
  const g = parts(ts, country, { hour: "numeric", minute: "2-digit", hour12: true });
  return `${g("hour")}:${g("minute")} ${g("dayPeriod").toLowerCase()}`;
}

/** "22:00" → "10pm", "07:30" → "7:30am" (compact, for summaries). */
export function fmtHHMM(hhmm: string, long = false): string {
  const [hs, ms] = hhmm.split(":");
  const h = Number(hs);
  const m = Number(ms);
  const period = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (long) return `${h12}:${String(m).padStart(2, "0")} ${period}`;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${period}`;
}

export function isSameDay(a: number, b: number, country?: string) {
  return fmtDate(a, country) === fmtDate(b, country);
}

/** "active now" / "2 days ago" / "3 h ago" */
export function ago(ts: number, now = Date.now()): string {
  const min = Math.round((now - ts) / 60_000);
  if (min < 5) return "active now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export const CONSENT_META: Record<AccountConsentKey, { label: string; description: string }> = {
  personalise: { label: "Learn from my activity", description: "Optional. Your education profile always powers your matches; this only lets Providia also learn from what you save and open." },
  aiProfile: { label: "AI can read my profile", description: "Only the fields and files you pick for each draft. No training on your data." },
  anonImprove: { label: "Anonymised improvement data", description: "Aggregate, de-identified usage that helps us fix what confuses people." },
  reminders: { label: "Deadline reminders", description: "An email 7 and 2 days before deadlines you saved (Plus adds 14 days and 1 day), plus in-app nudges." },
  documents: { label: "Documents & results storage", description: "Keeps your results and files in your private Vault." },
  digest: { label: "Weekly email digest", description: "New scholarships that fit your profile. Max 1 email a week." },
};

/** Labels for consent-log keys (both layers). */
export function logKeyLabel(layer: "cookie" | "account", key: string): string {
  if (layer === "cookie") {
    const c: Record<string, string> = { analytics: "Analytics", personalisation: "Personalisation", advertising: "Advertising", marketing: "Marketing messages" };
    return `Cookies · ${c[key] ?? key}`;
  }
  if (key === "terms") return "Terms + Privacy Policy";
  return CONSENT_META[key as AccountConsentKey]?.label ?? key;
}

export const ACTION_LABEL: Record<string, string> = {
  accepted: "Accepted",
  rejected: "Rejected",
  "turned-on": "Turned on",
  "turned-off": "Turned off",
  agreed: "Agreed",
  withdrawn: "Withdrawn",
};

/** "v1.2" → "Privacy Policy v1.2" etc. */
export function versionLabel(layer: "cookie" | "account", key: string, version: string): string {
  if (key === "terms" && version.startsWith("v")) return `Terms ${version}`;
  if (version.includes("·") || /[A-Za-z]{3,}/.test(version)) return version;
  if (layer === "cookie") return `Cookie Policy ${version}`;
  if (key === "documents") return `Consent card ${version}`;
  return `Privacy Policy ${version}`;
}

export const VARIANT_LABEL: Record<string, string> = {
  signup: "Sign-up form",
  "consent-card": "Documents consent card",
  banner: "Cookie banner",
  "tcf-banner": "Cookie banner (TCF)",
  "preference-centre": "Preference Centre",
  settings: "Cookie settings",
  "me-privacy": "Me › Privacy",
  "notification-settings": "Notification settings",
};

export function initials(name: string): string {
  const p = name.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1]?.[0] ?? "") : "")).toUpperCase();
}
