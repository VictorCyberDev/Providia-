import type { AcademicResult, ProvidiaUserContext } from "../context/types";

export const RESOLVER_VERSION = "ctx-1.0.0";
/** Bump when the rule tables in ./rules.ts change, so stored conclusions can be recomputed. */
export const RULE_VERSION = "rules-2026-11-03";

export type RequirementType =
  | "academic_result" | "academic_transcript" | "national_exam" | "passport" | "student_id" | "english_language"
  | "cv" | "personal_statement" | "recommendation" | "research_proposal" | "admission_offer" | "proof_of_funds"
  | "credential_evaluation" | "translation" | "portfolio" | "interview" | "application_form" | "other";

export type Certainty = "confirmed" | "likely" | "conditional" | "unknown";

/** Higher index = lower precedence. Opportunity-specific verified facts beat everything. */
export const LAYERS = ["opportunity", "institution", "destination", "education_country", "regional", "generic"] as const;
export type RuleLayer = (typeof LAYERS)[number];

export interface RequirementSource {
  url?: string;
  name?: string;
  checkedAt?: string;
}

export interface RequirementDefinition {
  id: string;
  type: RequirementType;
  label: string;
  certainty: Certainty;
  required: boolean;
  reason?: string;
  source?: RequirementSource;
  dependencies?: string[];
  /** Which layer produced this. Stored so the UI can say "Required by the official scholarship page". */
  layer: RuleLayer;
  /** "visa" requirements are real but belong to a later stage; never presented as scholarship requirements. */
  scope: "scholarship" | "visa";
  quantity?: number;
  /** Legacy Vault document key, when the requirement maps to one. */
  doc?: string;
  /** Inline academic minimum (legacy `Requirement.min` / `Opportunity.minCgpa`). */
  minimum?: { value: number; scale: number };
  /** Transcript handling, when the type is academic_transcript. */
  transcript?: TranscriptPolicy;
}

export interface TranscriptPolicy {
  /** What the funder accepts. */
  mode: "official_required" | "copy_accepted" | "unknown";
  /** The institution must send it directly to the funder. */
  directDelivery?: boolean;
  translationRequired?: boolean;
  credentialEvaluationRequired?: boolean;
  /** The funder collects it through its application platform (e.g. an upload portal that requests it from the school). */
  platformDelivery?: boolean;
  /** Every rule needs these. Absent on a legacy/unknown policy. */
  source?: { name: string; url?: string };
  checkedAt?: string;
  confidence?: "verified" | "likely" | "unknown";
}

export type RequirementStatus = "satisfied" | "missing" | "incomplete" | "needs_verification" | "not_applicable" | "waiting_external" | "blocked";

export type EvidenceOfficialStatus = "user_copy" | "institution_issued" | "verified" | "official_delivery_required" | "official_delivery_completed";

export interface EvidenceRecord {
  id: string;
  /** Legacy doc type key, e.g. "transcript", "cv", "passport". */
  type: string;
  officialStatus?: EvidenceOfficialStatus;
  language?: string;
  country?: string;
  institution?: string;
  issuedAt?: string;
  expiresAt?: string;
  userVerified?: boolean;
}

export interface ApplicationLike {
  id: string;
  oppId: string;
  status: string;
  checklist: Record<string, boolean>;
  attachments?: Record<string, string>;
  statement: { text: string; savedAt: number | null } | null;
  letterIds: string[];
}

export interface OpportunityLike {
  id: string;
  title: string;
  /** Host country, ISO alpha-2 or "XX". */
  country: string;
  deadline: string;
  officialUrl: string;
  lastVerified?: string;
  minCgpa?: { value: number; scale: number };
  requirements: Array<{ doc: string; label: string; status: "confirmed" | "verify"; min?: { cgpa?: number; scale?: number; words?: number } }>;
  statementPrompt?: { prompt: string; words?: number };
  sources?: string[];
  /** Verified, structured requirements from ingestion (optional, additive). */
  structuredRequirements?: RequirementDefinition[];
  transcriptPolicy?: TranscriptPolicy;
  /** Institution-specific requirements (optional, additive). */
  institutionRequirements?: RequirementDefinition[];
}

export interface ResolveInput {
  userContext: ProvidiaUserContext;
  opportunity: OpportunityLike;
  application?: ApplicationLike | null;
  evidence: { documents: EvidenceRecord[]; cvExists?: boolean };
}

export interface ResolvedAction {
  id: string;
  title: string;
  explanation: string;
  route: string;
  /** True when the route leaves Providia (the official application site). */
  external?: boolean;
  priority: number;
  estimatedEffort?: string;
  deadlineImpact?: string;
  blocking?: boolean;
  /** The capability the action opens. Internal only: never shown to users. */
  capability: "gpa" | "transcript" | "cv" | "statement" | "recommendation" | "documents" | "interview" | "learn" | "official_site" | "english" | "none";
}

export interface ResolvedRequirement {
  requirement: RequirementDefinition;
  status: RequirementStatus;
  certainty: Certainty;
  reason: string;
  missingData: string[];
  action: ResolvedAction | null;
  priority: number;
  route: string | null;
  outcome?: "meets" | "below" | "cannot_compare";
  result?: AcademicResult;
  versions: { resolver: string; rules: string; sourceCheckedAt?: string };
}
