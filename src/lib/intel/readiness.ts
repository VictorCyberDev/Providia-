import { docLabel, type Requirement } from "@/data";
import type { Application, CvDoc, LetterDraft, VaultDoc } from "@/lib/store";
import { cvEvidence } from "./profile";
import type { PrepKind, ReadinessItem, ReadinessResult } from "./types";

/**
 * The ONE readiness function: what the student already has for an opportunity's official requirements.
 * Works before an application is started (from the Vault, CV builder and letters) and during one (adds the
 * statement, attached documents and checklist). Items the official page lists but Providia hasn't confirmed
 * ("verify") never count as covered until the student confirms them on the application.
 */
export interface ReadinessInput {
  requirements: Requirement[];
  app?: Application | null;
  vault: VaultDoc[];
  letters: LetterDraft[];
  cv?: CvDoc;
}

const SHORT: Record<string, string> = { recommendation: "Recommendation letter", statement: "Personal statement", waec: "WAEC result" };
export const requirementLabel = (doc: string) => SHORT[doc] ?? docLabel(doc);

const ACADEMIC = new Set(["transcript", "cgpa-slip", "waec", "jamb"]);
/** The kind of preparation a requirement's document type is. */
export function prepKind(doc: string): PrepKind {
  if (doc === "statement" || doc === "recommendation" || doc === "cv") return doc;
  if (doc === "english-test") return "language";
  if (ACADEMIC.has(doc)) return "academic";
  return "document";
}

function item(req: Requirement, input: ReadinessInput): ReadinessItem {
  const { app, vault, letters, cv } = input;
  const base = { doc: req.doc, label: requirementLabel(req.doc), kind: prepKind(req.doc), verify: req.status === "verify" };
  const checked = Boolean(app?.checklist[req.doc]);

  if (req.doc === "statement") {
    const d = app?.statement;
    if (d?.savedAt && d.text.trim()) return { ...base, status: "covered", via: "statement", note: "Draft saved to this application" };
    if (d?.text.trim() || d?.answers?.some(Boolean)) return { ...base, status: "in-progress", via: "statement", note: "Started, not finished" };
    return { ...base, status: "missing", note: app ? "Not started" : "Written for each application" };
  }

  if (req.doc === "recommendation") {
    const mine = app ? letters.filter((l) => app.letterIds.includes(l.id)) : [];
    if (checked || mine.some((l) => l.share?.status === "signed")) return { ...base, status: "covered", via: "letter", note: checked ? "Marked as ready" : "Signed by your referee" };
    const going = mine.find((l) => l.text.trim() || (l.share && !l.share.revoked));
    if (going) return { ...base, status: "in-progress", via: "letter", note: going.share && !going.share.revoked ? "With your referee" : "Draft ready to share" };
    return { ...base, status: "missing", note: "Ask a referee early: they often need a week" };
  }

  if (req.doc === "cv") {
    if (checked || vault.some((d) => d.type === "cv")) return { ...base, status: "covered", via: checked ? "checklist" : "vault", note: "CV in your Vault" };
    if (cvEvidence(cv).exists) return { ...base, status: "covered", via: "cv-builder", note: "From your CV builder" };
    return { ...base, status: "missing", note: "Build one in minutes with the CV builder" };
  }

  if (checked) return { ...base, status: "covered", via: "checklist", note: "Marked as ready" };
  if (vault.some((d) => d.type === req.doc)) return { ...base, status: "covered", via: "vault", note: "In your Vault" };
  return { ...base, status: "missing", note: "Not in your Vault yet" };
}

export function assessReadiness(input: ReadinessInput): ReadinessResult {
  const items = input.requirements.map((req) => {
    const it = item(req, input);
    // An unconfirmed requirement is never "done" until the student checks it on the official page.
    if (it.verify && it.status === "covered" && !input.app?.checklist[`verify:${it.doc}`]) return { ...it, status: "uncertain" as const, note: `${it.note} · check the official page` };
    return it;
  });
  const covered = items.filter((i) => i.status === "covered").length;
  const total = items.length;
  const byKind: ReadinessResult["byKind"] = {};
  for (const i of items) {
    const k = (byKind[i.kind] ??= { covered: 0, total: 0 });
    k.total++;
    if (i.status === "covered") k.covered++;
  }
  return {
    byKind,
    pct: total ? Math.round((100 * covered) / total) : null,
    covered,
    total,
    items,
    missing: items.filter((i) => i.status === "missing"),
    inProgress: items.filter((i) => i.status === "in-progress"),
    uncertain: items.filter((i) => i.status === "uncertain"),
  };
}
