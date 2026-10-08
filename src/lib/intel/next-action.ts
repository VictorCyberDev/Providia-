import type { Opportunity } from "@/data/types";
import type { Application } from "@/lib/store";
import { daysUntil, formatDate } from "@/lib/format";
import { LEAD_DAYS } from "./config";
import { actionFor } from "./gaps";
import type { MatchV2, NextAction, PrepKind, ReadinessItem, ReadinessResult } from "./types";

/**
 * The ONE next-best-action rule for an opportunity. Deterministic, in this order:
 *  1. Flagged listing → nothing (never recommended).
 *  2. Closed → find others still open.
 *  3. Already submitted → practise the interview if the official process mentions one, else track it.
 *  4. Not eligible (evidence) → find others; the failing rule is the reason.
 *  5. Eligibility can't be checked (country or level missing) → complete the profile.
 *  6. Unfinished preparation → the item with the longest usual lead time (LEAD_DAYS) first, so slow steps
 *     (referees) start before quick ones; urgent when fewer days are left than that lead time.
 *  7. Listed-but-unconfirmed requirements → check the official page.
 *  8. Nothing left to prepare → start the application, or apply now if it's started.
 */
export interface NextActionInput {
  o: Opportunity;
  match: MatchV2;
  readiness: ReadinessResult;
  app?: Application | null;
  today: string;
}

const KIND_ORDER: PrepKind[] = ["recommendation", "statement", "academic", "language", "document", "cv"];

const WHY: Record<PrepKind, string> = {
  recommendation: "Referees usually need about a week, so ask first",
  statement: "It’s written for this application and takes a few sittings",
  academic: "Academic records can take days to get from your school",
  language: "It’s on the official list and not in your Vault yet",
  document: "It’s on the official list and not in your Vault yet",
  cv: "It’s on the official list, and the CV builder makes one from your profile",
};

const PREP_ACTION = { statement: "draft-statement", recommendation: "request-recommendation", cv: "build-cv", document: "upload-document", academic: "upload-document", language: "upload-document" } as const;

/** True when the official process (as recorded from the official page) includes an interview. */
export function mentionsInterview(o: Opportunity): boolean {
  const a = o.article;
  const text = [...(a?.howToApply ?? []), ...(a?.timeline ?? []).map((t) => `${t.label} ${t.value}`), a?.insight.typicalTimeline ?? ""].join(" ");
  return /\binterview/i.test(text);
}

function pickPrep(items: ReadinessItem[]): ReadinessItem | null {
  let best: ReadinessItem | null = null;
  for (const i of items) {
    if (!best) best = i;
    else if (LEAD_DAYS[i.kind] > LEAD_DAYS[best.kind] || (LEAD_DAYS[i.kind] === LEAD_DAYS[best.kind] && KIND_ORDER.indexOf(i.kind) < KIND_ORDER.indexOf(best.kind))) best = i;
  }
  return best;
}

export function nextBestAction({ o, match, readiness, app, today }: NextActionInput): NextAction | null {
  if (o.trust === "warning") return null;
  const days = daysUntil(o.deadline, new Date(`${today}T00:00:00Z`));
  const daysText = days === 0 ? "Closes today" : `Closes in ${days} ${days === 1 ? "day" : "days"}`;

  if (days < 0) return { action: actionFor("find-other", o, app), reason: `It closed on ${formatDate(o.deadline)}.`, urgent: false };

  if (app && (app.status === "submitted" || app.status === "decision")) {
    return mentionsInterview(o)
      ? { action: actionFor("practice-interview", o, app), reason: "The official process includes an interview.", urgent: false }
      : { action: actionFor("track-application", o, app), reason: "You’ve submitted it. Keep an eye out for the decision.", urgent: false };
  }

  const elig = match.eligibility;
  if (elig.state === "not-eligible") {
    const rule = elig.rules.find((r) => r.state === "not-eligible");
    return { action: actionFor("find-other", o, app), reason: rule?.reason ?? "You don’t meet the official requirements.", urgent: false };
  }
  const missingCore = elig.rules.filter((r) => (r.dimension === "country" || r.dimension === "level") && r.state === "cannot-tell" && r.source === "your-profile");
  if (missingCore.length) {
    const what = missingCore.map((r) => (r.dimension === "country" ? "country" : "level of study")).join(" and ");
    return { action: actionFor("complete-profile", o, app), reason: `We can’t confirm you’re eligible without your ${what}.`, urgent: false };
  }

  const prep = pickPrep([...readiness.missing, ...readiness.inProgress]);
  if (prep) {
    const base = actionFor(PREP_ACTION[prep.kind], o, app, prep.doc);
    const started = prep.status === "in-progress";
    const label = prep.kind === "document" || prep.kind === "academic" || prep.kind === "language" ? `Upload your ${prep.label.toLowerCase()}` : started ? `Finish: ${prep.label.toLowerCase()}` : base.label;
    const urgent = days <= LEAD_DAYS[prep.kind];
    return { action: { ...base, label }, reason: `${urgent ? `${daysText}. ` : ""}${WHY[prep.kind]}.`, urgent };
  }

  const unsure = readiness.uncertain[0];
  if (unsure) return { action: { ...actionFor("verify-requirement", o, app), label: "Verify this requirement" }, reason: `The official page lists ${unsure.label.toLowerCase()}, but Providia hasn’t confirmed it. Check it there.`, urgent: false };

  if (!app) {
    const why = readiness.total ? "You have everything it asks for." : "We couldn’t record a document list from the official page, so follow its steps.";
    return { action: actionFor("start-application", o, app), reason: why, urgent: days <= 3 };
  }
  return { action: actionFor("apply-now", o, app), reason: `Everything on the list is ready. ${daysText}.`, urgent: days <= 3 };
}
