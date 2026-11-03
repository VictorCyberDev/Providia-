import { resultPrompt } from "../academic/terms";
import type { ProvidiaUserContext } from "../context/types";
import type { OpportunityLike, RequirementDefinition, RequirementStatus, ResolvedAction } from "../requirements/types";

/**
 * Action Resolver: requirement + status -> the one thing the student should do, with a real route.
 * Components never choose a tool. `capability` is internal vocabulary and is never rendered.
 */
export interface ActionScope {
  ctx: ProvidiaUserContext;
  opportunity: OpportunityLike;
  applicationId?: string | null;
  /** Human reason a dependency blocks this step. */
  blockedBy?: string;
}

const enc = encodeURIComponent;
const appBase = (s: ActionScope) => (s.applicationId ? `/app/applications/${s.applicationId}` : null);

export function actionRoute(type: RequirementType_, s: ActionScope, doc?: string): { route: string; external?: boolean; capability: ResolvedAction["capability"] } {
  const opp = enc(s.opportunity.id);
  switch (type) {
    case "academic_result": return { route: `/app/tools/cgpa?for=${opp}${s.applicationId ? `&app=${enc(s.applicationId)}` : ""}`, capability: "gpa" };
    case "academic_transcript": return { route: appBase(s) ? `${appBase(s)}/transcript` : `/app/vault?add=transcript&for=${opp}`, capability: "transcript" };
    case "translation":
    case "credential_evaluation": return { route: appBase(s) ? `${appBase(s)}/transcript` : `/app/vault?add=transcript&for=${opp}`, capability: "transcript" };
    case "cv": return { route: `/app/tools/cv?for=${opp}`, capability: "cv" };
    case "personal_statement": return { route: appBase(s) ? `${appBase(s)}/statement` : `/app/s/${opp}`, capability: "statement" };
    case "recommendation": return { route: `/app/letters?for=${opp}`, capability: "recommendation" };
    case "interview": return { route: "/app/launch/interviews", capability: "interview" };
    case "application_form": return { route: s.opportunity.officialUrl, external: true, capability: "official_site" };
    case "english_language": return { route: `/app/vault?add=english-test&for=${opp}`, capability: "english" };
    default: return { route: `/app/vault?add=${enc(doc ?? type)}&for=${opp}`, capability: "documents" };
  }
}
type RequirementType_ = RequirementDefinition["type"];

const EFFORT: Partial<Record<RequirementType_, string>> = {
  academic_result: "1 minute", academic_transcript: "Request today; can take days", recommendation: "Ask first; referees need about a week",
  personal_statement: "A few sittings", cv: "10 minutes", english_language: "Test booking takes weeks", proof_of_funds: "Collect when applying for a visa",
  credential_evaluation: "Takes weeks", translation: "Takes days",
};

const BASE: Partial<Record<RequirementType_, number>> = {
  academic_result: 90, academic_transcript: 80, credential_evaluation: 78, translation: 74, recommendation: 76, english_language: 70,
  personal_statement: 60, research_proposal: 58, cv: 50, admission_offer: 66, passport: 45, national_exam: 55, student_id: 35, proof_of_funds: 20,
};

export function basePriority(type: RequirementType_): number {
  return BASE[type] ?? 40;
}

/** Student-facing noun for a requirement TYPE, so action titles never depend on a lower-cased free-form label ("Add offer for an auckland master's"). */
const NOUN: Partial<Record<RequirementType_, string>> = {
  passport: "your passport", student_id: "your student ID", english_language: "your English test result", research_proposal: "your research proposal",
  admission_offer: "your admission offer", proof_of_funds: "your proof of funds", national_exam: "your exam result", portfolio: "your portfolio",
  credential_evaluation: "your credential evaluation report", translation: "your translation",
};

export function resolveAction(req: RequirementDefinition, status: RequirementStatus, s: ActionScope): ResolvedAction | null {
  if (status === "satisfied" || status === "not_applicable") return null;
  const where = actionRoute(req.type, s, req.doc);
  const base = { route: where.route, ...(where.external ? { external: true } : {}), capability: where.capability, priority: basePriority(req.type), ...(EFFORT[req.type] ? { estimatedEffort: EFFORT[req.type] } : {}) };
  const blocking = req.required && req.certainty !== "unknown";

  if (status === "blocked") {
    return { id: `act:${req.id}:blocked`, title: "You cannot complete this step yet", explanation: s.blockedBy ?? "Finish the step before it first.", ...base, priority: base.priority - 30, blocking: false };
  }
  if (status === "waiting_external") {
    return { id: `act:${req.id}:wait`, title: `Waiting for ${req.label.toLowerCase()}`, explanation: "You have asked for it. Providia will keep it on your list until it arrives.", ...base, priority: 30, blocking: false };
  }
  // Listed but unconfirmed (or a copy whose acceptability is unknown): send them to the official page, never guess.
  if (status === "needs_verification" && req.type !== "academic_result") {
    return { id: `act:${req.id}:verify`, title: "Check the official page", explanation: req.type === "academic_transcript" ? "The funder's page says whether a copy of your transcript is enough, or whether your school must send it." : "This is listed for the scholarship but not confirmed. The official page is the source of truth.", route: s.opportunity.officialUrl, external: true, capability: "official_site", priority: Math.min(base.priority, 55), blocking: false };
  }
  switch (req.type) {
    case "academic_result": {
      const p = resultPrompt(s.ctx.education.educationCountry?.value, s.ctx.education.level, s.opportunity.title);
      return { id: `act:${req.id}`, title: p.title, explanation: status === "needs_verification" ? "Your saved result is on a different scale from this scholarship's minimum. Check the official page for how it compares." : p.explanation, ...base, blocking: true, deadlineImpact: "Decides whether you are eligible." };
    }
    case "academic_transcript":
      return { id: `act:${req.id}`, title: req.transcript?.mode === "official_required" ? "Get your official transcript" : "Add your transcript", explanation: req.transcript?.directDelivery ? "Your school has to send this directly. Providia shows you how to ask for it." : "This application asks for your academic record. Providia shows you how to get it from your school.", ...base, blocking, deadlineImpact: "Schools can take days to issue it, so ask early." };
    case "personal_statement":
      return { id: `act:${req.id}`, title: status === "incomplete" ? "Finish your personal statement" : "Start your personal statement", explanation: "Your own story in your own words. Providia helps you shape it; you decide what it says.", ...base, blocking };
    case "recommendation":
      return { id: `act:${req.id}`, title: status === "incomplete" ? "Finish your recommendation requests" : "Prepare your recommendation requests", explanation: "Referees need time. Asking first keeps the rest of the application moving.", ...base, blocking, deadlineImpact: "Referees usually need about a week." };
    case "cv":
      return { id: `act:${req.id}`, title: "Build your CV", explanation: "This application asks for a CV. Providia builds one from your profile.", ...base, blocking };
    case "application_form":
      return { id: `act:${req.id}`, title: "Continue on the official scholarship website", explanation: "Providia helps you prepare. You apply on the funder's own site.", ...base, blocking: false };
    default:
      return { id: `act:${req.id}`, title: NOUN[req.type] ? `Add ${NOUN[req.type]}` : `Add: ${req.label}`, explanation: req.reason ?? "The application asks for this.", ...base, blocking };
  }
}
