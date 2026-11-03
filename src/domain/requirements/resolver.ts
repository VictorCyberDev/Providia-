import { academicSystemFor } from "../academic/registry";
import { meetsMinimum } from "../academic/result";
import { basePriority, resolveAction } from "../actions/resolve";
import { destinationRules, educationCountryRules, genericRules } from "./rules";
import {
  LAYERS, RESOLVER_VERSION, RULE_VERSION,
  type ApplicationLike, type EvidenceRecord, type OpportunityLike, type RequirementDefinition, type RequirementStatus,
  type RequirementType, type ResolveInput, type ResolvedRequirement, type TranscriptPolicy,
} from "./types";

const DOC_TO_TYPE: Record<string, RequirementType> = {
  waec: "national_exam", jamb: "national_exam", kcse: "national_exam", nsc: "national_exam",
  "cgpa-slip": "academic_result", transcript: "academic_transcript", "student-id": "student_id", passport: "passport",
  "english-test": "english_language", cv: "cv", recommendation: "recommendation", statement: "personal_statement",
  "proof-of-funds": "proof_of_funds", "admission-letter": "admission_offer", "research-proposal": "research_proposal",
};
const WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4 };
const quantityOf = (label: string): number | undefined => {
  const m = label.toLowerCase().match(/\b(\d+|one|two|three|four)\b/);
  return m ? (WORDS[m[1]!] ?? Number(m[1])) : undefined;
};

/** Opportunity's own list (legacy shape) -> definitions. A "verify" item is real but unconfirmed: certainty "likely", never "confirmed". */
export function definitionsFromOpportunity(o: OpportunityLike): RequirementDefinition[] {
  const source = { url: o.officialUrl, name: "Official scholarship page", ...(o.lastVerified ? { checkedAt: o.lastVerified } : {}) };
  const out: RequirementDefinition[] = o.requirements.map((r, i) => {
    const type = DOC_TO_TYPE[r.doc] ?? "other";
    return {
      id: `req:${type === "other" ? `${r.doc}-${i}` : type}`, type, label: r.label, doc: r.doc, layer: "opportunity", scope: "scholarship", required: true,
      certainty: r.status === "confirmed" ? "confirmed" : "likely", source,
      reason: r.status === "confirmed" ? "Required by the official scholarship page." : "Listed for this scholarship but not confirmed. Check the official page.",
      ...(quantityOf(r.label) && type === "recommendation" ? { quantity: quantityOf(r.label)! } : {}),
      ...(r.min?.cgpa !== undefined && r.min.scale !== undefined ? { minimum: { value: r.min.cgpa, scale: r.min.scale } } : {}),
    };
  });
  if (o.minCgpa && !out.some((d) => d.type === "academic_result")) {
    out.push({ id: "req:academic_result", type: "academic_result", label: "Minimum academic result", layer: "opportunity", scope: "scholarship", required: true, certainty: "confirmed", source, reason: "This scholarship sets an academic minimum.", minimum: o.minCgpa });
  }
  if (o.statementPrompt && !out.some((d) => d.type === "personal_statement")) {
    out.push({ id: "req:personal_statement", type: "personal_statement", label: "Personal statement", layer: "opportunity", scope: "scholarship", required: true, certainty: "confirmed", source, reason: "The official page sets a statement prompt." });
  }
  for (const t of out) if (t.type === "academic_transcript") t.transcript = o.transcriptPolicy ?? { mode: "unknown" };
  return out;
}

/**
 * Precedence: opportunity-specific verified > institution > destination > education country > regional/generic.
 * The first layer to state a requirement TYPE owns it; a lower layer is dropped, never merged, so a country
 * default cannot override an explicit scholarship requirement.
 */
export function collectRequirements(i: ResolveInput): RequirementDefinition[] {
  const { opportunity: o, userContext: c } = i;
  const level = c.education.level;
  const candidates: RequirementDefinition[] = [
    ...(o.structuredRequirements ?? []),
    ...definitionsFromOpportunity(o).filter((d) => !(o.structuredRequirements ?? []).some((s) => s.type === d.type && s.id === d.id)),
    ...(o.institutionRequirements ?? []),
    ...destinationRules(o.country),
    ...educationCountryRules(c.education.educationCountry?.value, level),
    ...genericRules(level),
  ];
  const rank = (d: RequirementDefinition) => LAYERS.indexOf(d.layer);
  const owner = new Map<string, number>();
  for (const d of candidates) {
    const key = `${d.type}:${d.scope}`;
    const best = owner.get(key);
    if (best === undefined || rank(d) < best) owner.set(key, rank(d));
  }
  const seen = new Set<string>();
  const out: RequirementDefinition[] = [];
  for (const d of candidates) {
    if (rank(d) !== owner.get(`${d.type}:${d.scope}`)) continue;
    // "other" items from the opportunity are distinct by id; typed ones are unique per type.
    const k = d.type === "other" ? d.id : `${d.type}:${d.scope}:${d.id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(d);
  }
  // Attach the opportunity's transcript policy to whichever layer produced the transcript requirement.
  for (const d of out) if (d.type === "academic_transcript" && !d.transcript) d.transcript = o.transcriptPolicy ?? { mode: "unknown" };
  // Policy-driven dependencies: translation / credential evaluation come after the transcript.
  const tp = out.find((d) => d.type === "academic_transcript")?.transcript;
  if (tp) {
    if (tp.translationRequired && !out.some((d) => d.type === "translation")) out.push({ id: "req:translation", type: "translation", label: "Certified translation of your transcript", certainty: "confirmed", required: true, layer: "opportunity", scope: "scholarship", dependencies: [out.find((d) => d.type === "academic_transcript")!.id], reason: "The official page asks for a translation.", source: { url: o.officialUrl, name: "Official scholarship page" } });
    if (tp.credentialEvaluationRequired && !out.some((d) => d.type === "credential_evaluation")) out.push({ id: "req:credential_evaluation", type: "credential_evaluation", label: "Credential evaluation report", certainty: "confirmed", required: true, layer: "opportunity", scope: "scholarship", dependencies: [out.find((d) => d.type === "academic_transcript")!.id], reason: "The official page asks for a credential evaluation.", source: { url: o.officialUrl, name: "Official scholarship page" } });
  }
  return out;
}

const hasDoc = (docs: EvidenceRecord[], ...types: string[]) => docs.filter((d) => types.includes(d.type));

function evaluate(d: RequirementDefinition, i: ResolveInput, app: ApplicationLike | null | undefined): { status: RequirementStatus; reason: string; missing: string[]; outcome?: "meets" | "below" | "cannot_compare" } {
  const docs = i.evidence.documents;
  const ck = (k: string) => Boolean(app?.checklist[k]);
  const attached = d.doc ? Boolean(app?.attachments?.[d.doc]) : false;
  const ok = (reason: string) => ({ status: "satisfied" as const, reason, missing: [] as string[] });
  const miss = (reason: string, missing: string[] = []) => ({ status: "missing" as const, reason, missing });

  switch (d.type) {
    case "academic_result": {
      const res = i.userContext.education.academicResult;
      if (!res) return miss("Your result is not in your profile yet.", ["academic_result"]);
      if (!d.minimum) return ok("Your result is in your profile.");
      const verdict = meetsMinimum(res, d.minimum);
      if (verdict === "cannot_compare") return { status: "needs_verification", reason: "Your result is on a different scale from the minimum. Check the official page.", missing: [], outcome: verdict };
      return { status: "satisfied", reason: verdict === "meets" ? "Your result meets the stated minimum." : "Your result is below the stated minimum. Check the official page before you spend time on this one.", missing: [], outcome: verdict };
    }
    case "academic_transcript": {
      const t: TranscriptPolicy = d.transcript ?? { mode: "unknown" };
      const mine = hasDoc(docs, "transcript", "cgpa-slip");
      if (t.mode === "copy_accepted") return mine.length || attached || ck("transcript") ? ok("A copy of your transcript is accepted.") : miss("A copy of your transcript is accepted.", ["transcript"]);
      const issued = mine.some((m) => m.officialStatus === "institution_issued" || m.officialStatus === "verified" || m.officialStatus === "official_delivery_completed");
      const delivered = mine.some((m) => m.officialStatus === "official_delivery_completed") || ck("transcript:delivered");
      if (t.mode === "official_required" && t.directDelivery) {
        if (delivered) return ok("Your school has sent the official transcript.");
        if (ck("transcript:requested")) return { status: "waiting_external", reason: "You have asked your school to send it.", missing: [] };
        return miss("Your school has to send this transcript directly. Uploading a copy is not enough.", ["official_delivery"]);
      }
      if (t.mode === "official_required") {
        if (issued) return ok("You have an institution-issued transcript.");
        if (mine.length) return { status: "needs_verification", reason: "What you uploaded is your own copy. This application asks for an official one.", missing: ["official_copy"] };
        return miss("This application asks for an official transcript.", ["transcript"]);
      }
      if (mine.length || ck("transcript")) {
        // Unknown policy: we cannot say a copy is enough, so we do not say it is "ready".
        return ck("transcript") ? ok("You confirmed your transcript is ready.") : { status: "needs_verification", reason: "Your transcript copy is in Documents. Check the official page for whether a copy is enough.", missing: ["official_check"] };
      }
      return miss("This application usually asks for an academic transcript.", ["transcript"]);
    }
    case "personal_statement": {
      const s = app?.statement;
      if (s?.savedAt) return ok("Your statement is saved.");
      if (s && s.text.trim()) return { status: "incomplete", reason: "Your statement is started but not saved as final.", missing: ["statement"] };
      return miss("You have not started your statement.", ["statement"]);
    }
    case "recommendation": {
      const need = d.quantity ?? 1;
      const have = app?.letterIds.length ?? 0;
      if (have >= need || ck("recommendation")) return ok("Your recommendation requests are ready.");
      if (have > 0) return { status: "incomplete", reason: `${have} of ${need} recommendation requests are ready.`, missing: ["recommendation"] };
      return miss(`${need === 1 ? "A recommendation letter is" : `${need} recommendation letters are`} needed.`, ["recommendation"]);
    }
    case "cv":
      return i.evidence.cvExists || hasDoc(docs, "cv").length || ck("cv") ? ok("Your CV is ready.") : miss("You have not built a CV yet.", ["cv"]);
    case "national_exam":
      return hasDoc(docs, d.doc ?? "", "waec", "jamb", "kcse", "nsc").length || attached || ck(d.doc ?? "national_exam") ? ok("Your exam result is in Documents.") : miss("Your national exam result is not in Documents yet.", ["national_exam"]);
    default: {
      const found = d.doc ? hasDoc(docs, d.doc).length > 0 : false;
      return found || attached || ck(d.doc ?? d.type) || ck(d.id) ? ok("Added.") : miss(d.reason ?? "Not added yet.", [d.doc ?? d.type]);
    }
  }
}

/**
 * Resolve every requirement for (student × destination × opportunity).
 * Dependencies are honoured: a step whose prerequisite is not satisfied is "blocked" and says what to do first.
 */
export function resolveRequirements(i: ResolveInput): ResolvedRequirement[] {
  const defs = collectRequirements(i);
  const app = i.application;
  const base = defs.map((d) => {
    const e = evaluate(d, i, app);
    // Same contract as the legacy readiness: a requirement the official page lists but Providia has not confirmed is never "done"
    // until the person confirms it on the official page (checklist "verify:<doc>").
    if (e.status === "satisfied" && d.layer === "opportunity" && d.certainty !== "confirmed" && d.doc && !app?.checklist[`verify:${d.doc}`]) {
      return { d, e: { status: "needs_verification" as const, reason: `${e.reason} Listed for this scholarship but not confirmed. Check the official page.`, missing: [] as string[] } };
    }
    return { d, e };
  });
  const statusOf = new Map(base.map((b) => [b.d.id, b.e.status]));
  const labelOf = new Map(base.map((b) => [b.d.id, b.d.label]));

  return base.map(({ d, e }) => {
    let { status, reason } = e;
    let blockedBy: string | undefined;
    const unmet = (d.dependencies ?? []).filter((dep) => statusOf.has(dep) && statusOf.get(dep) !== "satisfied");
    if (unmet.length && status !== "satisfied") {
      status = "blocked";
      blockedBy = `First complete: ${labelOf.get(unmet[0]!)!.toLowerCase()}.`;
      reason = `You cannot complete this step yet. ${blockedBy}`;
    }
    if (d.scope === "visa") status = status === "satisfied" ? "satisfied" : "not_applicable";
    const action = resolveAction(d, status, { ctx: i.userContext, opportunity: i.opportunity, applicationId: app?.id ?? null, blockedBy });
    const certainty = d.certainty;
    return {
      requirement: d, status, certainty, reason, missingData: e.missing, action,
      priority: status === "satisfied" || status === "not_applicable" ? 0 : (action?.priority ?? basePriority(d.type)),
      route: action?.route ?? null,
      ...(e.outcome ? { outcome: e.outcome } : {}),
      versions: { resolver: RESOLVER_VERSION, rules: RULE_VERSION, ...(d.source?.checkedAt ? { sourceCheckedAt: d.source.checkedAt } : {}) },
    };
  });
}

/** What the student sees as "why": honest about who says so. */
export function whyWeAsk(r: ResolvedRequirement): { text: string; sourceUrl?: string; sourceName?: string; hedge: boolean } {
  const q = r.requirement;
  const hedge = q.certainty !== "confirmed";
  return { text: q.reason ?? r.reason, hedge, ...(q.source?.url ? { sourceUrl: q.source.url } : {}), ...(q.source?.name ? { sourceName: q.source.name } : {}) };
}

export const isOpenRequirement = (r: ResolvedRequirement) => r.status !== "satisfied" && r.status !== "not_applicable";
export { academicSystemFor };
