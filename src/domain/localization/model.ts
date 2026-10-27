export type ContentClass =
  | "GLOBAL"
  | "LOCALE"
  | "MARKET"
  | "EDUCATION_SYSTEM"
  | "DESTINATION"
  | "PERSONALIZED"
  | "LEGAL";

export type WritingDirection = "ltr" | "rtl";
export type StudyLevel = "secondary" | "undergraduate" | "postgraduate" | "doctoral" | "professional" | "other";

export interface InterfaceContext {
  language: string;
  locale: string;
  direction: WritingDirection;
}

export interface PersonContext {
  citizenships: string[];
  legalResidences: string[];
  studyCountry?: string;
}

export interface GradeValue {
  value: string;
  scale?: string;
  schemeId?: string;
}

export interface ExamEvidence {
  examId: string;
  score?: string;
  year?: string;
  grades?: Array<{ subject: string; grade: string }>;
}

export interface EducationContext {
  systemId?: string;
  qualificationId?: string;
  institution?: string;
  level?: StudyLevel;
  field?: string;
  grade?: GradeValue;
  exams: ExamEvidence[];
  status?: "studying" | "completed" | "paused" | "other";
}

export interface GoalContext {
  destinationCountries: string[];
  desiredLevel?: StudyLevel;
  fields: string[];
  fundingPreference?: "any" | "partial" | "full";
  careerInterests: string[];
}

export interface DisplayContext {
  timezone?: string;
  dateStyle?: "locale" | "day-month-year" | "month-day-year";
  timeStyle?: "12h" | "24h";
  currency?: string;
}

export interface UserLocalizationContext {
  interface: InterfaceContext;
  person: PersonContext;
  education: EducationContext;
  goals: GoalContext;
  display: DisplayContext;
}

export interface OpportunityLocalizationContext {
  hostCountry?: string;
  eligibleCitizenships?: string[];
  eligibleResidences?: string[];
  acceptedQualificationIds?: string[];
  requiredExamIds?: string[];
  requiredEvidenceIds?: string[];
  destinationCountry?: string;
  fundingCurrency?: string;
  deadline?: { kind: "date" | "instant"; value: string; timezone?: string };
  sourceUrl?: string;
  verification?: "verified" | "needs-verification" | "warning";
}

export const WORLDWIDE_CONTEXT: UserLocalizationContext = {
  interface: { language: "en", locale: "en", direction: "ltr" },
  person: { citizenships: [], legalResidences: [] },
  education: { exams: [] },
  goals: { destinationCountries: [], fields: [], careerInterests: [] },
  display: {},
};

/** Identity facts must be explicit user/profile data, never network/device inference. */
export function hasExplicitMarketContext(context: UserLocalizationContext): boolean {
  return Boolean(
    context.person.citizenships.length ||
      context.person.legalResidences.length ||
      context.person.studyCountry ||
      context.education.systemId ||
      context.goals.destinationCountries.length,
  );
}
