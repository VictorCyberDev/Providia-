/**
 * Providia Context Engine: the canonical read-model of "who is this student".
 *
 * It is a READ model. The store/profile stays the write path; `buildUserContext` adapts it.
 * Location facts carry provenance so a guess (IP) never overwrites something the person told us.
 */
export type LocationSource = "user" | "signup" | "institution" | "ip" | "imported";
export type Confidence = "confirmed" | "inferred" | "unknown";

export interface Located<T = string> {
  value: T;
  source: LocationSource;
  confidence: Confidence;
  /** ISO timestamp of when this fact was last set. */
  at?: string;
}

export type EducationLevel = "secondary" | "undergraduate" | "postgraduate";

export type ResultSystem = "gpa" | "cgpa" | "percentage" | "degree_class" | "atar" | "abitur" | "grade" | "custom";

/** What the institution reports, exactly. Never silently converted to a 4.0 GPA. */
export interface AcademicResult {
  rawValue?: number;
  rawScale?: number;
  system: ResultSystem;
  displayLabel: string;
  /** Only for system "degree_class", e.g. "2:1". */
  classLabel?: string;
  institutionId?: string;
  educationCountry?: string;
  source: "user" | "document" | "institution";
  verified?: boolean;
}

export interface InstitutionRef {
  id?: string;
  name: string;
  country?: string;
}

export interface EducationHistoryEntry {
  institution?: InstitutionRef;
  country?: string;
  level?: EducationLevel;
  qualification?: string;
  field?: string;
  startYear?: number;
  endYear?: number;
  result?: AcademicResult;
}

export interface ProvidiaUserContext {
  identity: {
    citizenshipCountries: Located<string[]> | null;
  };
  education: {
    /** Where the qualification is being earned. Drives grading terms and exam names. */
    educationCountry: Located | null;
    currentInstitution?: InstitutionRef;
    history: EducationHistoryEntry[];
    level?: EducationLevel;
    field?: string;
    course?: string;
    academicResult?: AcademicResult;
  };
  destinations: {
    preferredCountries: string[];
    opportunityTypes: string[];
  };
  environment: {
    /** A hint only. Never used to pick an education system. */
    detectedCountry?: string;
    residenceCountry: Located | null;
    timezone?: string;
    locale?: string;
    currency?: string;
  };
  progress: {
    documentsAvailable: string[];
    savedOpportunityIds: string[];
    activeApplicationIds: string[];
    /** What is known, in the order of usefulness. See profileReadiness. */
    readiness: ProfileReadiness;
  };
  currentContext?: { opportunityId?: string; applicationId?: string; requirementId?: string };
}

export interface ProfileReadiness {
  /** Country + level + course/field: enough to find and rank opportunities. */
  canMatch: boolean;
  /** Has a stated academic result: eligibility checks on grades are accurate. */
  canCheckAcademicEligibility: boolean;
  /** Missing, in the order we would ask for them. */
  missingForMatching: Array<"educationCountry" | "level" | "field">;
  /** Short, human statement, not a score. */
  summary: string;
}
