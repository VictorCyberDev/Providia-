"use client";
import { assessReadiness } from "@/lib/intel/readiness";
import { DEMO_TODAY, DOC_TYPES, getOpportunity, type Opportunity, type Requirement } from "@/data";
import { daysUntil } from "@/lib/format";
import type { Application, CvDoc, LetterDraft, Profile, VaultDoc } from "@/lib/store";

/** Light view of an opportunity. Falls back gracefully when a seeded listing isn't in the data yet. */
export interface OppLite {
  id: string;
  title: string;
  shortTitle: string;
  deadline: string | null;
  deadlineNote?: string;
  requirements: Requirement[];
  statementPrompt?: { prompt: string; words?: number };
  officialUrl: string;
  provider: string;
  missing: boolean;
}

const FALLBACK_TITLES: Record<string, string> = {};

const humanize = (slug: string) =>
  slug
    .split("-")
    .filter((w) => !/^\d{4}$/.test(w))
    .map((w) => (w.length <= 3 && w !== "and" && w !== "of" && w !== "the" && w !== "in" ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1)))
    .join(" ");

/** A saved or tracked live-only record may disappear from the current catalogue after expiry, withdrawal or a network error.
 * Retain its local workspace identity without inventing a working scholarship portal. */
export function unresolvedSavedOpportunityIds(saved: readonly string[], tracked: readonly string[], opportunities: readonly Opportunity[]): string[] {
  const current = new Set(opportunities.flatMap((o) => [o.id, o.slug]));
  return [...new Set([...saved, ...tracked])].filter((id) => !current.has(id) && !getOpportunity(id));
}

export function oppFor(oppId: string, opportunities: readonly Opportunity[] = []): OppLite {
  // The in-app Explore and article routes use the runtime catalogue; resolving only
  // bundled examples silently drops live-only saved applications from this workflow.
  const o = opportunities.find((item) => item.id === oppId || item.slug === oppId) ?? getOpportunity(oppId);
  if (o) {
    return {
      id: o.id,
      title: o.title,
      shortTitle: o.shortTitle,
      deadline: o.deadline,
      deadlineNote: o.deadlineNote,
      requirements: o.requirements,
      statementPrompt: o.statementPrompt,
      officialUrl: o.officialUrl || "",
      provider: o.provider,
      missing: false,
    };
  }
  const name = FALLBACK_TITLES[oppId] ?? humanize(oppId);
  return { id: oppId, title: name, shortTitle: name, deadline: null, requirements: [], officialUrl: "", provider: "Unknown provider", missing: true };
}

export const TODAY = new Date(DEMO_TODAY + "T00:00:00Z");
/** UTC date is live in production; inject asOf for deterministic regression tests. */
export const daysLeftOf = (deadline: string | null, asOf: string = new Date().toISOString().slice(0, 10)) =>
  deadline ? daysUntil(deadline, new Date(`${asOf}T00:00:00Z`)) : null;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "24 Sep" (canvas style; en-GB would print "Sept"). */
export const fmtDay = (ts: number) => {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtIsoDay = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
export const fmtTime = (ts: number) => new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).format(ts);

export function whenLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const y = new Date(today.getTime() - 86_400_000);
  if (sameDay) return `Today, ${fmtTime(ts)}`;
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return fmtDay(ts);
}

export function daysText(n: number | null): string {
  if (n === null) return "Deadline on the official page";
  if (n < 0) return "Closed";
  if (n === 0) return "Closes today";
  if (n === 1) return "1 day left";
  return `${n} days left`;
}

export const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
export const wordLimitFor = (o: OppLite) => o.statementPrompt?.words ?? o.requirements.find((r) => r.doc === "statement")?.min?.words ?? 500;

export type ReqTone = "done" | "draft" | "todo";
export interface ReqState {
  req: Requirement;
  label: string;
  tone: ReqTone;
  /** Counts toward readiness (verify items only after "I've checked this"). */
  done: boolean;
  subtitle: string;
  verify: boolean;
  verified: boolean;
  vaultDoc: VaultDoc | null;
  kind: "vault" | "statement" | "letter" | "other";
  letter?: LetterDraft;
}

/**
 * Display state for each requirement on an application (tone, subtitle, attached document). Whether an item is
 * DONE comes from the canonical readiness function (src/lib/intel/readiness.ts), so every screen agrees.
 */
export function requirementStates(app: Application, opp: OppLite, vault: VaultDoc[], letters: LetterDraft[], profile: Profile, cv?: CvDoc): ReqState[] {
  const canonical = assessReadiness({ requirements: opp.requirements, app, vault, letters, cv }).items;
  return opp.requirements.map((req, idx) => {
    const verify = req.status === "verify";
    const verified = Boolean(app.checklist[`verify:${req.doc}`]);
    const meta = DOC_TYPES[req.doc];
    const label = meta?.label?.replace("WAEC / NECO result", "WAEC result") ?? req.label;
    let tone: ReqTone = "todo";
    let subtitle = "";
    let vaultDoc: VaultDoc | null = null;
    let kind: ReqState["kind"] = "other";
    let letter: LetterDraft | undefined;

    if (req.doc === "statement") {
      kind = "statement";
      const d = app.statement;
      const limit = wordLimitFor(opp);
      if (d?.savedAt && d.text.trim()) {
        tone = "done";
        subtitle = `Draft ready · ${wordCount(d.text)} / ${limit} words`;
      } else if (d?.text.trim()) {
        tone = "draft";
        subtitle = `In progress · ${wordCount(d.text)} / ${limit} words`;
      } else if (d?.answers.some(Boolean)) {
        tone = "draft";
        subtitle = "Questions started · no draft yet";
      } else {
        subtitle = `Not started · up to ${limit} words`;
      }
    } else if (req.doc === "recommendation") {
      kind = "letter";
      letter = letters.find((l) => app.letterIds.includes(l.id));
      const referee = letter?.refereeName.replace(/\s*\(sample\)/i, "") || "your referee";
      if (app.checklist.recommendation || letter?.share?.status === "signed") {
        tone = "done";
        subtitle = letter?.share?.status === "signed" ? `Signed by ${referee}` : "Marked as ready";
      } else if (letter?.share && !letter.share.revoked) {
        tone = "draft";
        subtitle = letter.share.status === "opened" ? `${referee} opened it · not signed yet` : `Shared with ${referee} · not opened yet`;
      } else if (letter?.text.trim()) {
        tone = "draft";
        subtitle = `Draft ready · share it with ${referee}`;
      } else {
        subtitle = "Not started · ask a lecturer";
      }
    } else if (meta?.vault) {
      kind = "vault";
      const attachedId = app.attachments?.[req.doc];
      vaultDoc = (attachedId && vault.find((v) => v.id === attachedId)) || null;
      const ofType = vault.find((v) => v.type === req.doc) ?? null;
      if (app.checklist[req.doc]) {
        tone = "done";
        vaultDoc = vaultDoc ?? ofType;
        if (vaultDoc) {
          subtitle =
            req.doc === "cgpa-slip" && profile.cgpa
              ? `From Vault · ${profile.cgpa.value.toFixed(2)} / ${profile.cgpa.scale}.0`
              : `From Vault · added ${fmtDay(vaultDoc.addedAt)}`;
        } else subtitle = "Marked as ready · not in your Vault";
      } else if (ofType) {
        vaultDoc = ofType;
        subtitle = "In your Vault · not attached yet";
      } else {
        subtitle = "Not in your Vault yet";
      }
    } else {
      subtitle = app.checklist[req.doc] ? "Marked as ready" : "Not started";
      tone = app.checklist[req.doc] ? "done" : "todo";
    }

    const c = canonical[idx];
    if (c?.status === "covered" && tone === "todo") {
      // Covered without being attached (e.g. in the Vault, or from the CV builder): ready, attach when submitting.
      tone = "done";
      if (c.via === "cv-builder") subtitle = "From your CV builder · download it as a PDF";
    }
    if (verify && !verified) subtitle = `${subtitle} · Check the official page`;
    const done = c?.status === "covered";
    return { req, label, tone, done, subtitle, verify, verified, vaultDoc, kind, letter };
  });
}

/** Counts over requirementStates (whose `done` comes from the canonical readiness function). */
export function readiness(states: ReqState[]): { done: number; total: number; pct: number } {
  const total = states.length;
  const done = states.filter((s) => s.done).length;
  return { done, total, pct: total ? done / total : 0 };
}

export function adviceFor(states: ReqState[], days: number | null): string {
  const left = states.filter((s) => !s.done);
  if (!states.length) return "Check the official page for the full list of requirements.";
  if (!left.length) return "Everything’s ready. Submit on the official portal, then confirm here.";
  const letterLeft = left.some((s) => s.kind === "letter");
  const unverified = left.filter((s) => s.verify && !s.verified && s.tone === "done").length;
  if (left.length === 1 && letterLeft) return "One letter left. Most referees need about 5 days.";
  if (unverified && unverified === left.length) return `Check ${unverified === 1 ? "one item" : `${unverified} items`} on the official page.`;
  const lead = `${left.length} ${left.length === 1 ? "item" : "items"} left.`;
  if (letterLeft) return `${lead} Ask your referee first — most need about 5 days.`;
  if (days !== null && days <= 7) return `${lead} Start with the quickest one.`;
  return `${lead} You have time — one at a time is fine.`;
}

/** First name for friendly copy. */
export const firstName = (full: string | undefined | null) => (full ?? "").trim().split(/\s+/)[0] || "there";

/** Everyone gets the same account whatever their age, so nothing is locked behind a guardian step. */
export const needsGuardian = (_p: Profile) => false;

export const FREE_AI_DRAFTS = 3;
