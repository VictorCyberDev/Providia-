/**
 * Pure derivations for Home, Explore, Quick Panel and the article page.
 * Everything is computed from the local store: no network, no server.
 * All deadline maths uses today’s date (DEMO_TODAY, set when the page loads).
 */
import { DEMO_TODAY, getOpportunities, getOpportunity, isWarning, regionFor, type Opportunity } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import type { Application, CvDoc, LetterDraft, Profile, State, VaultDoc } from "@/lib/store";
import { assessMatch, assessOpportunity, intelProfileOf, matchRank, type ActionKind, type MatchV2 } from "@/lib/intel";
import { assessReadiness } from "@/lib/intel/readiness";

export const isOpen = (o: Opportunity) => daysLeft(o.deadline) >= 0;

/* ---------- Profile strength ---------- */

export interface StrengthItem {
  key: string;
  label: string;
  weight: number;
  done: boolean;
  href: string;
}

/**
 * Weighted completeness. The two heaviest optional items are the documents
 * most scholarships ask for later (JAMB result, passport data page).
 */
export function profileStrength(p: Profile, vault: VaultDoc[]): { pct: number; items: StrengthItem[]; missing: StrengthItem[] } {
  const has = (type: string) => vault.some((d) => d.type === type);
  const items: StrengthItem[] = [
    { key: "country", label: "Country", weight: 8, done: Boolean(p.country), href: "/onboarding" },
    { key: "phone", label: "Phone number", weight: 8, done: Boolean(p.phone), href: "/onboarding" },
    { key: "level", label: "Education level", weight: 10, done: Boolean(p.level), href: "/onboarding" },
    { key: "course", label: "Course and school", weight: 12, done: Boolean(p.course || p.fields.length), href: "/onboarding" },
    { key: "cgpa", label: "Current CGPA", weight: 12, done: Boolean(p.cgpa), href: "/onboarding" },
    { key: "waec", label: "WAEC result", weight: 14, done: has("waec") || Boolean(p.exams.waec?.grades?.length), href: "/onboarding" },
    { key: "jamb", label: "JAMB result", weight: 14, done: has("jamb") || Boolean(p.exams.jamb?.score), href: "/onboarding" },
    { key: "student-id", label: "Student ID", weight: 8, done: has("student-id"), href: "/app/vault" },
    { key: "passport", label: "Passport data page", weight: 14, done: has("passport"), href: "/app/vault" },
  ];
  const pct = items.reduce((n, i) => n + (i.done ? i.weight : 0), 0);
  return { pct, items, missing: items.filter((i) => !i.done) };
}

/** Items that block matching entirely (new-user empty state). */
export function matchBlockers(p: Profile): string[] {
  const out: string[] = [];
  if (!p.level) out.push("Education level");
  if (!p.course && !p.fields.length) out.push("Course or field");
  if (!p.country) out.push("Country");
  return out;
}

/* ---------- Application readiness ---------- */

export interface Readiness {
  pct: number;
  have: number;
  total: number;
  missing: Array<{ doc: string; label: string }>;
  statementDrafted: boolean;
}

/** Home's view of readiness, from the canonical function in src/lib/intel/readiness.ts. */
export function readiness(app: Application, o: Opportunity, vault: VaultDoc[], letters: LetterDraft[], cv?: CvDoc): Readiness {
  const r = assessReadiness({ requirements: o.requirements, app, vault, letters, cv });
  return {
    pct: r.pct ?? 0,
    have: r.covered,
    total: r.total,
    missing: r.items.filter((i) => i.status !== "covered").map((i) => ({ doc: i.doc, label: i.label })),
    statementDrafted: Boolean(app.statement?.text),
  };
}

export function readinessLine(r: Readiness): string {
  const parts: string[] = [];
  if (r.missing.length) parts.push(`Missing: ${r.missing.map((m) => m.label).join(", ")}`);
  else parts.push("Everything is ready");
  if (r.statementDrafted && !r.missing.some((m) => m.doc === "statement")) parts.push("Personal statement drafted");
  return parts.join(" · ");
}

/* ---------- Deadlines ---------- */

export interface Upcoming {
  o: Opportunity;
  days: number;
  app?: Application;
}

/** Saved opportunities and open applications (not yet submitted), soonest first. */
export function upcomingDeadlines(saved: string[], applications: Application[]): Upcoming[] {
  const ids = new Set<string>(saved);
  applications.filter((a) => a.status !== "submitted" && a.status !== "decision").forEach((a) => ids.add(a.oppId));
  const out: Upcoming[] = [];
  ids.forEach((id) => {
    const o = getOpportunity(id);
    if (!o || isWarning(o)) return;
    const days = daysLeft(o.deadline);
    if (days < 0) return;
    out.push({ o, days, app: applications.find((a) => a.oppId === o.id) });
  });
  return out.sort((a, b) => a.days - b.days);
}

/* ---------- Next best action ---------- */

export interface NextAction {
  title: string;
  cta: string;
  href: string;
  /** Why this step (from src/lib/intel/next-action.ts). */
  reason?: string;
  external?: boolean;
  /** Present when the CTA starts an application first. */
  startOppId?: string;
  /** Where to go once the application is started (defaults to the application page). */
  thenPath?: "statement";
}

const CTA: Record<ActionKind, string> = {
  "complete-profile": "Finish",
  "upload-document": "Add",
  "draft-statement": "Start",
  "request-recommendation": "Start",
  "build-cv": "Build",
  "verify-requirement": "Check",
  "start-application": "Start",
  "apply-now": "Open",
  "practice-interview": "Practise",
  "track-application": "Open",
  "find-other": "Explore",
};
const FOR_OPP = new Set<ActionKind>(["draft-statement", "request-recommendation", "start-application", "apply-now", "verify-requirement"]);

/**
 * Home's single next step: the canonical next best action (src/lib/intel/next-action.ts) for the opportunity in
 * focus (the soonest application in progress, else the soonest saved one).
 */
export function nextBestAction(s: Pick<State, "profile" | "vault" | "applications" | "letters" | "saved" | "cv"> & { personalise?: boolean }, today = DEMO_TODAY): NextAction {
  const blockers = matchBlockers(s.profile);
  if (blockers.length) return { title: `Add your ${blockers[0]!.toLowerCase()} to see matches`, cta: "Finish", href: "/onboarding" };

  const upcoming = upcomingDeadlines(s.saved, s.applications);
  const u = upcoming.find((x) => x.app) ?? upcoming[0];
  if (!u) return { title: "Save a scholarship you like to plan your next step", cta: "Explore", href: "/app/explore" };
  const intel = assessOpportunity(u.o, intelProfileOf(s.profile, s.personalise ?? true), { vault: s.vault, letters: s.letters, cv: s.cv }, u.app ?? null, today);
  const next = intel.next;
  if (!next) return { title: "Save a scholarship you like to plan your next step", cta: "Explore", href: "/app/explore" };
  const a = next.action;
  return {
    title: FOR_OPP.has(a.kind) ? `${a.label} for ${u.o.shortTitle}` : a.label,
    cta: CTA[a.kind],
    href: a.href,
    reason: next.reason,
    external: a.external,
    ...(a.startApplication ? { startOppId: u.o.id, ...(a.kind === "draft-statement" ? { thenPath: "statement" as const } : {}) } : {}),
  };
}

/* ---------- Matches ---------- */

export interface Scored {
  o: Opportunity;
  match: MatchV2;
  region: "local" | "africa" | "global";
}

/**
 * Open, non-warning, non-hidden opportunities you could apply for, by Match v2 (src/lib/intel/match.ts):
 * estimated matches first, then "can't tell yet"; not-eligible ones are left out. Warnings are never recommended.
 */
export function bestMatches(profile: Profile, personalise: boolean, hidden: string[]): Scored[] {
  const ip = intelProfileOf(profile, personalise);
  return getOpportunities()
    .filter((o) => !isWarning(o) && !hidden.includes(o.id) && isOpen(o))
    .map((o) => ({ o, match: assessMatch(o, ip), region: regionFor(o, profile.country) }))
    .filter((m) => m.match.eligibility.state !== "not-eligible")
    .sort((a, b) => matchRank(b.match) - matchRank(a.match) || daysLeft(a.o.deadline) - daysLeft(b.o.deadline));
}

/** Similar open opportunities for "closed" and 404 pages, and Related. */
export function similarOpen(o: Opportunity | null, limit = 3): Opportunity[] {
  const open = getOpportunities().filter((x) => !isWarning(x) && isOpen(x) && x.id !== o?.id);
  const score = (x: Opportunity) => {
    let n = x.trust === "verified" ? 2 : 0;
    if (!o) return n + (daysLeft(x.deadline) >= 7 ? 1 : 0);
    if (x.fields.some((f) => o.fields.includes(f))) n += 3;
    if (x.country === o.country) n += 2;
    if (x.levels.some((l) => o.levels.includes(l))) n += 2;
    return n;
  };
  return open.sort((a, b) => score(b) - score(a) || daysLeft(a.deadline) - daysLeft(b.deadline)).slice(0, limit);
}

/* ---------- Dates ---------- */

const TZ: Record<string, string> = { NG: "Africa/Lagos", GH: "Africa/Accra", KE: "Africa/Nairobi", ZA: "Africa/Johannesburg", EG: "Africa/Cairo" };
export const tzFor = (country: string) => TZ[country];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "30 Sep" / "30 Sep 2026" (en-GB gives "Sept", the canvas uses "Sep"). */
export function dayMonth(iso: string, year = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}${year ? ` ${y}` : ""}`;
}
