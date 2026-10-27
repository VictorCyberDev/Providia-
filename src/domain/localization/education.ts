import type { EducationContext, StudyLevel } from "./model";

export interface QualificationDefinition {
  id: string;
  label: string;
  level: StudyLevel;
  grading?: string[];
}

export interface EducationSystemDefinition {
  id: string;
  label: string;
  availableIn: string[];
  qualifications: QualificationDefinition[];
  optionalExamIds?: string[];
}

export const EDUCATION_SYSTEMS: EducationSystemDefinition[] = [
  {
    id: "ng-secondary",
    label: "Nigeria secondary qualifications",
    availableIn: ["NG"],
    qualifications: [
      { id: "waec", label: "WAEC / WASSCE", level: "secondary" },
      { id: "neco", label: "NECO", level: "secondary" },
    ],
    optionalExamIds: ["jamb"],
  },
  {
    id: "india-cbse",
    label: "CBSE",
    availableIn: ["IN"],
    qualifications: [{ id: "cbse-12", label: "CBSE Class XII", level: "secondary", grading: ["percentage", "grade"] }],
    optionalExamIds: ["jee"],
  },
  {
    id: "india-isc",
    label: "CISCE / ISC",
    availableIn: ["IN"],
    qualifications: [{ id: "isc-12", label: "ISC Class XII", level: "secondary", grading: ["percentage", "grade"] }],
  },
  {
    id: "international-baccalaureate",
    label: "International Baccalaureate",
    availableIn: ["*"],
    qualifications: [{ id: "ib-diploma", label: "IB Diploma", level: "secondary", grading: ["ib-45"] }],
  },
  {
    id: "cambridge",
    label: "Cambridge International",
    availableIn: ["*"],
    qualifications: [
      { id: "cambridge-igcse", label: "Cambridge IGCSE", level: "secondary" },
      { id: "cambridge-a-level", label: "Cambridge International A Level", level: "secondary" },
    ],
  },
  {
    id: "us-secondary",
    label: "United States high school",
    availableIn: ["US"],
    qualifications: [{ id: "us-high-school", label: "High school diploma", level: "secondary", grading: ["gpa-4", "percentage"] }],
    optionalExamIds: ["sat", "act", "ap"],
  },
  {
    id: "uk-england-wales-ni",
    label: "England, Wales & Northern Ireland",
    availableIn: ["GB"],
    qualifications: [
      { id: "gcse", label: "GCSE", level: "secondary" },
      { id: "a-level", label: "A levels", level: "secondary" },
      { id: "btec", label: "BTEC", level: "secondary" },
    ],
  },
  {
    id: "uk-scotland",
    label: "Scotland",
    availableIn: ["GB"],
    qualifications: [
      { id: "scottish-highers", label: "Scottish Highers", level: "secondary" },
      { id: "advanced-highers", label: "Advanced Highers", level: "secondary" },
    ],
  },
  {
    id: "university",
    label: "University / higher education",
    availableIn: ["*"],
    qualifications: [
      { id: "university-gpa", label: "University GPA / CGPA", level: "undergraduate", grading: ["gpa-4", "cgpa-5", "cgpa-7", "cgpa-10", "percentage", "classification"] },
      { id: "bachelors", label: "Bachelor's degree", level: "postgraduate" },
      { id: "masters", label: "Master's degree", level: "doctoral" },
    ],
  },
];

export interface OpportunityEducationRequirement {
  acceptedLevels?: StudyLevel[];
  acceptedQualificationIds?: string[];
  requiredExamIds?: string[];
  requiredEvidenceIds?: string[];
}

export interface EducationQuestion {
  key: string;
  reason: string;
  kind: "system" | "qualification" | "level" | "exam" | "evidence";
}

export function systemsAvailableForStudyCountry(country?: string): EducationSystemDefinition[] {
  if (!country) return EDUCATION_SYSTEMS.filter((s) => s.availableIn.includes("*"));
  return EDUCATION_SYSTEMS.filter((s) => s.availableIn.includes("*") || s.availableIn.includes(country));
}

export function qualificationsForSystem(systemId?: string): QualificationDefinition[] {
  if (!systemId) return [];
  return EDUCATION_SYSTEMS.find((system) => system.id === systemId)?.qualifications ?? [];
}

/**
 * Ask only for missing information that can materially evaluate an opportunity.
 * Country narrows choices; it never inserts a country exam as a universal requirement.
 */
export function deriveEducationQuestions(context: EducationContext, requirement: OpportunityEducationRequirement): EducationQuestion[] {
  const questions: EducationQuestion[] = [];
  if (requirement.acceptedLevels?.length && !context.level) {
    questions.push({ key: "education.level", reason: "This opportunity limits eligible study levels.", kind: "level" });
  }
  if (requirement.acceptedQualificationIds?.length && !context.systemId) {
    questions.push({ key: "education.system", reason: "We need your education system to check accepted qualifications.", kind: "system" });
  }
  if (requirement.acceptedQualificationIds?.length && !context.qualificationId) {
    questions.push({ key: "education.qualification", reason: "This opportunity lists accepted qualifications.", kind: "qualification" });
  }
  const knownExams = new Set(context.exams.map((exam) => exam.examId));
  for (const examId of requirement.requiredExamIds ?? []) {
    if (!knownExams.has(examId)) questions.push({ key: `education.exam.${examId}`, reason: `This opportunity requires ${examId.toUpperCase()} evidence.`, kind: "exam" });
  }
  for (const evidenceId of requirement.requiredEvidenceIds ?? []) {
    questions.push({ key: `education.evidence.${evidenceId}`, reason: `This opportunity requires ${evidenceId.replaceAll("-", " ")}.`, kind: "evidence" });
  }
  return questions;
}
