import type { ResolvedRequirement } from "../requirements/types";

export type StepState = "done" | "current" | "todo";
export interface RoadmapStep {
  id: "eligibility" | "documents" | "materials" | "references" | "apply" | "submitted";
  label: string;
  state: StepState;
  /** Short, factual status line. */
  detail: string;
}

export interface RoadmapInput {
  /** From explainMatch: an unknown/blocked academic or profile check means eligibility is not fully checked. */
  eligibilityChecked: boolean;
  eligible: boolean;
  resolved: ResolvedRequirement[];
  /** AppStatus-like: "saved" | "in-progress" | "submitted" | "decision" or null when not started. */
  appStatus: string | null;
}

const open = (r: ResolvedRequirement) => r.requirement.scope === "scholarship" && r.requirement.required && r.status !== "satisfied" && r.status !== "not_applicable";
const of = (types: string[], rs: ResolvedRequirement[]) => rs.filter((r) => r.requirement.scope === "scholarship" && r.requirement.required && types.includes(r.requirement.type));

/** The same six steps for every scholarship, each with a state derived from the resolved requirements. */
export function roadmapFor(i: RoadmapInput): RoadmapStep[] {
  const docs = of(["academic_transcript", "academic_result", "national_exam", "passport", "student_id", "english_language", "admission_offer", "proof_of_funds", "credential_evaluation", "translation", "other"], i.resolved);
  const materials = of(["cv", "personal_statement", "research_proposal", "portfolio"], i.resolved);
  const refs = of(["recommendation"], i.resolved);
  const submitted = i.appStatus === "submitted" || i.appStatus === "decision";
  const part = (rs: ResolvedRequirement[]) => ({ left: rs.filter(open).length, total: rs.length });
  const d = part(docs), m = part(materials), r = part(refs);
  const mk = (id: RoadmapStep["id"], label: string, done: boolean, detail: string): Omit<RoadmapStep, "state"> & { done: boolean } => ({ id, label, done, detail });
  const raw = [
    mk("eligibility", "Check eligibility", i.eligibilityChecked && i.eligible, i.eligible ? (i.eligibilityChecked ? "Checked against your profile" : "Add one thing to finish the check") : "A requirement does not match your profile"),
    mk("documents", "Prepare documents", d.total === 0 || d.left === 0, d.total === 0 ? "No documents listed" : d.left === 0 ? "Ready" : `${d.left} of ${d.total} still needed`),
    mk("materials", "Write your application", m.total === 0 || m.left === 0, m.total === 0 ? "Nothing to write" : m.left === 0 ? "Ready" : `${m.left} of ${m.total} still needed`),
    mk("references", "Get references", r.total === 0 || r.left === 0, r.total === 0 ? "None asked for" : r.left === 0 ? "Ready" : "Referees need about a week"),
    mk("apply", "Apply on the official website", submitted, "You apply on the funder's own site"),
    mk("submitted", "Mark as submitted", submitted, submitted ? "Submitted" : "Once you have applied"),
  ];
  const firstOpen = raw.findIndex((s) => !s.done);
  return raw.map((s, idx) => ({ id: s.id, label: s.label, detail: s.detail, state: s.done ? "done" : idx === firstOpen ? "current" : "todo" }));
}
