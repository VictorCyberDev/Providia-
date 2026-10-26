import type { Opportunity } from "@/data/types";
import type { Application } from "@/lib/store";
import { daysUntil } from "@/lib/format";
import { CLOSING_SOON_DAYS } from "./config";
import type { ActionKind, ActionLink, Gap, GapCategory, MatchV2, PrepKind, ReadinessItem, ReadinessResult } from "./types";

/**
 * The gap engine: everything standing between the student and a complete application for one opportunity,
 * each as a structured item with a link into the existing Providia tool that closes it. Deterministic and
 * built only from the profile, the official listing and the student's own Vault, letters, CV and application.
 */
export interface GapInput {
  o: Opportunity;
  match: MatchV2;
  readiness: ReadinessResult;
  app?: Application | null;
  today: string;
}

const PROFILE_SEVERITY: Record<string, Gap["severity"]> = { country: "blocker", level: "blocker" };

/** The link into an existing tool for an action on this opportunity. */
export function actionFor(kind: ActionKind, o: Opportunity, app?: Application | null, doc?: string): ActionLink {
  const appQ = app ? `&app=${app.id}` : "";
  switch (kind) {
    case "complete-profile":
      return { kind, label: "Complete your profile", href: "/onboarding" };
    case "upload-document":
      return { kind, label: "Add it to your Vault", href: `/app/vault?add=${encodeURIComponent(doc ?? "")}${appQ}` };
    case "draft-statement":
      return app
        ? { kind, label: "Draft your personal statement", href: `/app/applications/${app.id}/statement` }
        : { kind, label: "Draft your personal statement", href: "", startApplication: true };
    case "request-recommendation":
      return { kind, label: "Request a recommendation", href: app ? `/app/letters/new?app=${app.id}` : "/app/letters/new" };
    case "build-cv":
      return { kind, label: "Build your CV", href: "/app/tools/cv" };
    case "verify-requirement":
      return { kind, label: "Check the official page", href: o.officialUrl, external: true };
    case "start-application":
      return { kind, label: "Start your application", href: "", startApplication: true };
    case "apply-now":
      return { kind, label: "Apply now", href: app ? `/app/applications/${app.id}` : "", startApplication: !app };
    case "practice-interview":
      return { kind, label: "Practise the interview", href: "/app/launch/interviews" };
    case "track-application":
      return { kind, label: "Track your application", href: app ? `/app/applications/${app.id}` : "/app/applications" };
    case "find-other":
      return { kind, label: "See what you qualify for", href: "/app/explore" };
  }
}

const KIND_ACTION: Record<PrepKind, ActionKind> = {
  statement: "draft-statement",
  recommendation: "request-recommendation",
  cv: "build-cv",
  document: "upload-document",
  academic: "upload-document",
  language: "upload-document",
};

const KIND_CATEGORY: Record<PrepKind, GapCategory> = {
  statement: "statement",
  recommendation: "recommendation",
  cv: "cv",
  document: "document",
  academic: "academic",
  language: "language",
};

function prepGap(i: ReadinessItem, o: Opportunity, app?: Application | null): Gap {
  const started = i.status === "in-progress";
  const prompt = i.kind === "statement" && o.statementPrompt?.prompt ? ` · Prompt: ${o.statementPrompt.prompt}${o.statementPrompt.words ? ` (${o.statementPrompt.words} words)` : ""}` : "";
  return {
    id: `prep:${i.doc}`,
    category: KIND_CATEGORY[i.kind],
    label: `${started ? "Finish" : "Add"}: ${i.label}`,
    detail: `${i.note}${prompt}`,
    severity: "important",
    source: "official-source",
    action: actionFor(KIND_ACTION[i.kind], o, app, i.doc),
  };
}

const SEVERITY_ORDER: Record<Gap["severity"], number> = { blocker: 0, important: 1, info: 2 };

export function assessGaps({ o, match, readiness, app, today }: GapInput): Gap[] {
  const gaps: Gap[] = [];
  const days = daysUntil(o.deadline, new Date(`${today}T00:00:00Z`));

  if (days < 0) gaps.push({ id: "deadline:closed", category: "deadline", label: "This opportunity has closed", detail: `The deadline was ${o.deadline}.`, severity: "blocker", source: "official-source", action: actionFor("find-other", o) });

  // Eligibility: evidence you can't apply, conditions to read, or a CGPA on a different scale.
  for (const r of match.eligibility.rules) {
    if (r.state === "not-eligible")
      gaps.push({ id: `elig:${r.dimension}`, category: "eligibility-evidence", label: "Not open to you", detail: r.reason, severity: "blocker", source: r.source, action: actionFor("find-other", o) });
    else if (r.state === "likely")
      gaps.push({ id: `elig:${r.dimension}`, category: "eligibility-evidence", label: "Read the extra conditions", detail: r.reason, severity: "info", source: r.source, action: actionFor("verify-requirement", o) });
    else if (r.state === "cannot-tell" && r.source === "official-source" && r.dimension === "cgpa")
      gaps.push({ id: "elig:cgpa-scale", category: "academic", label: "Convert your CGPA", detail: r.reason, severity: "important", source: r.source, action: { kind: "verify-requirement", label: "Convert your CGPA", href: "/app/tools/cgpa" } });
    else if (r.state === "cannot-tell" && r.source === "official-source")
      gaps.push({ id: `elig:${r.dimension}`, category: "eligibility-evidence", label: "Confirm eligibility on the official page", detail: r.reason, severity: "info", source: r.source, action: actionFor("verify-requirement", o) });
  }

  // Profile: what the student hasn't told us yet (country and level decide eligibility, so they block).
  for (const f of match.factors) {
    if (f.value !== "unknown" || f.source !== "your-profile") continue;
    gaps.push({ id: `profile:${f.key}`, category: "profile", label: `Add your ${f.label.toLowerCase()}`, detail: f.reason, severity: PROFILE_SEVERITY[f.key] ?? "important", source: "your-profile", action: actionFor("complete-profile", o) });
  }

  // Preparation: official requirements not yet covered, then ones listed but not confirmed by Providia.
  for (const i of [...readiness.missing, ...readiness.inProgress]) gaps.push(prepGap(i, o, app));
  if (o.statementPrompt?.prompt && !o.requirements.some((r) => r.doc === "statement") && !app?.statement?.text.trim())
    gaps.push({ id: "questions:prompt", category: "application-questions", label: "Answer the application question", detail: o.statementPrompt.prompt, severity: "important", source: "official-source", action: actionFor("draft-statement", o, app) });
  for (const i of readiness.uncertain)
    gaps.push({ id: `verify:${i.doc}`, category: "eligibility-evidence", label: `Confirm: ${i.label}`, detail: "Listed, but Providia hasn’t confirmed it on the official page. Check it there.", severity: "info", source: "providia", action: actionFor("verify-requirement", o) });

  const open = gaps.filter((g) => g.severity !== "info").length;
  if (days >= 0 && days <= CLOSING_SOON_DAYS && open > 0)
    gaps.push({ id: "deadline:soon", category: "deadline", label: days === 0 ? "Closes today" : `Closes in ${days} ${days === 1 ? "day" : "days"}`, detail: `${open} ${open === 1 ? "thing" : "things"} still to prepare.`, severity: "important", source: "official-source", action: null });

  return gaps.map((g, i) => ({ g, i })).sort((a, b) => SEVERITY_ORDER[a.g.severity] - SEVERITY_ORDER[b.g.severity] || a.i - b.i).map((x) => x.g);
}
