/**
 * Pure derivations for Home, Explore, Quick Panel and the article page.
 * Everything is computed from the local store: no network, no server.
 * All deadline maths uses today’s date (DEMO_TODAY, set when the page loads).
 */
import { docLabel, getOpportunities, getOpportunity, isWarning, matchScore, regionFor, type MatchProfile, type Opportunity } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import type { Application, LetterDraft, Profile, State, VaultDoc } from "@/lib/store";

/* ---------- Match profile (mirrors useMatch's consent rule) ---------- */

export function matchProfileOf(p: Profile, personalise: boolean): MatchProfile {
  return {
    country: p.country,
    level: p.level,
    course: personalise ? p.course : "",
    fields: personalise ? p.fields : [],
    cgpa: personalise ? p.cgpa : null,
  };
}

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

const SHORT: Record<string, string> = {
  recommendation: "1 recommendation letter",
  statement: "Personal statement",
};

export interface Readiness {
  pct: number;
  have: number;
  total: number;
  missing: Array<{ doc: string; label: string }>;
  statementDrafted: boolean;
}

export function requirementMet(doc: string, app: Application | undefined, vault: VaultDoc[], letters: LetterDraft[]): boolean {
  if (app?.checklist[doc]) return true;
  if (doc === "statement") return Boolean(app?.statement?.text);
  if (doc === "recommendation") return Boolean(app && letters.some((l) => app.letterIds.includes(l.id) && l.share?.status === "signed"));
  return vault.some((d) => d.type === doc);
}

export function readiness(app: Application, o: Opportunity, vault: VaultDoc[], letters: LetterDraft[]): Readiness {
  const reqs = o.requirements;
  const missing = reqs.filter((r) => !requirementMet(r.doc, app, vault, letters)).map((r) => ({ doc: r.doc, label: SHORT[r.doc] ?? docLabel(r.doc) }));
  const total = reqs.length || 1;
  const have = reqs.length - missing.length;
  return { pct: Math.round((have / total) * 100), have, total: reqs.length, missing, statementDrafted: Boolean(app.statement?.text) };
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
  /** Present when the CTA starts an application first. */
  startOppId?: string;
}

export function nextBestAction(s: Pick<State, "profile" | "vault" | "applications" | "letters" | "saved">): NextAction {
  const blockers = matchBlockers(s.profile);
  if (blockers.length) return { title: `Add your ${blockers[0]!.toLowerCase()} to see matches`, cta: "Finish", href: "/onboarding" };

  const upcoming = upcomingDeadlines(s.saved, s.applications);
  const withApp = upcoming.filter((u) => u.app);
  for (const u of withApp) {
    const app = u.app!;
    const r = readiness(app, u.o, s.vault, s.letters);
    if (r.missing.some((m) => m.doc === "recommendation")) {
      return { title: "Ask a lecturer for your recommendation letter", cta: "Start", href: `/app/letters/new?app=${app.id}` };
    }
    if (r.missing.some((m) => m.doc === "statement")) {
      return { title: `Draft your personal statement for ${u.o.shortTitle}`, cta: "Start", href: `/app/applications/${app.id}/statement` };
    }
    const doc = r.missing[0];
    if (doc) return { title: `Add your ${doc.label} to your Vault`, cta: "Add", href: "/app/vault" };
    return { title: `Submit ${u.o.shortTitle} on the official portal`, cta: "Open", href: `/app/applications/${app.id}` };
  }
  const firstSaved = upcoming.find((u) => !u.app);
  if (firstSaved) return { title: `Start your application for ${firstSaved.o.shortTitle}`, cta: "Start", href: "", startOppId: firstSaved.o.id };
  return { title: "Save a scholarship you like to plan your next step", cta: "Explore", href: "/app/explore" };
}

/* ---------- Matches ---------- */

export interface Scored {
  o: Opportunity;
  score: number;
  region: "local" | "africa" | "global";
}

/** Open, non-warning, non-hidden opportunities sorted by match (warnings are never recommended). */
export function bestMatches(profile: Profile, personalise: boolean, hidden: string[]): Scored[] {
  const mp = matchProfileOf(profile, personalise);
  return getOpportunities()
    .filter((o) => !isWarning(o) && !hidden.includes(o.id) && isOpen(o))
    .map((o) => ({ o, score: matchScore(o, mp).score, region: regionFor(o, profile.country) }))
    .sort((a, b) => b.score - a.score || daysLeft(a.o.deadline) - daysLeft(b.o.deadline));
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
