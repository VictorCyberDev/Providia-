/**
 * Legacy requirements-matrix compatibility helpers.
 *
 * IMPORTANT GLOBALIZATION RULE:
 * A country is browsing/context information only. It must never select an education
 * system, qualification, grading scale or entrance exam for a person. New product
 * flows use `src/domain/localization/education.ts`, where the learner explicitly
 * selects the education system/qualification they actually use and opportunity
 * requirements determine which additional evidence is requested.
 *
 * This file remains only because older surfaces import `onboardingPlan` and
 * `USUALLY_NEED`. `onboardingPlan` is intentionally country-neutral; market guidance
 * is informational copy for explicitly scoped country pages and is never eligibility
 * evidence or a global-profile requirement.
 */
import type { Level } from "./types";

export type StepKind = "level" | "score" | "grades" | "cgpa" | "percent" | "class" | "upload-optional";

export interface PlanStep {
  id: string;
  kind: StepKind;
  title: string;
  question: string;
  help: string;
  estimate: string;
  optional?: boolean;
  max?: number;
  unit?: string;
  extraFields?: Array<{ id: string; label: string; hint?: string; optional?: boolean }>;
  gradeScale?: string[];
  doc?: string;
  verify?: boolean;
  scale?: 4 | 5 | 7 | 10;
}

const LEVEL: PlanStep = {
  id: "level",
  kind: "level",
  title: "Education level",
  question: "Where are you in your studies?",
  help: "Providia asks for the qualification and evidence that actually apply to you.",
  estimate: "10 sec",
};

const ACADEMIC_RECORD: PlanStep = {
  id: "academic-record",
  kind: "upload-optional",
  title: "Academic record",
  question: "Add an academic record if it helps",
  help: "Optional for now. Your selected education system and each opportunity determine which exact qualification, grades or exam evidence is relevant.",
  estimate: "Optional now",
  optional: true,
  doc: "transcript",
};

const UNIVERSITY_RESULT: PlanStep = {
  id: "university-result",
  kind: "upload-optional",
  title: "University result",
  question: "Add your university result if it helps",
  help: "Keep the result in the scale your institution uses. Providia does not infer a grading scale from country.",
  estimate: "Optional now",
  optional: true,
  doc: "transcript",
};

/**
 * @deprecated Country-driven onboarding is forbidden. The first argument is retained
 * only to avoid breaking older callers and is deliberately ignored.
 *
 * Use the structured education-domain model for new work:
 * `systemsAvailableForStudyCountry` only narrows choices, and
 * `deriveEducationQuestions` asks exams/evidence only when an opportunity requires it.
 */
export function onboardingPlan(_country: string, level: Level): PlanStep[] {
  if (!level) return [LEVEL];
  if (level === "postgraduate") return [LEVEL, UNIVERSITY_RESULT];
  return [LEVEL, ACADEMIC_RECORD];
}

export const MATRIX_AS_OF = "2025-10-19";
const FROM_MATRIX = "design/requirements-matrix.json — market research reference; verify against the official opportunity before using";

/**
 * Explicit market-page guidance only. These are examples of documents a person in a
 * market may encounter, not universal requirements and never profile defaults.
 * Country pages may show this context with an appropriate qualifier; global surfaces
 * and eligibility logic must not consume this map as facts about a user.
 */
export const USUALLY_NEED: Record<string, { text: string; sources: string }> = {
  NG: { text: "Depending on the education system and opportunity: WAEC/NECO, JAMB/UTME where explicitly required, university results or CGPA, references and identity evidence.", sources: FROM_MATRIX },
  GH: { text: "Depending on the education system and opportunity: WASSCE, university results or degree classification, CV, statement and references.", sources: FROM_MATRIX },
  KE: { text: "Depending on the education system and opportunity: KCSE, university results, CV, statement and references.", sources: FROM_MATRIX },
  ZA: { text: "Depending on the education system and opportunity: NSC/matric results, university averages, CV, statement and references.", sources: FROM_MATRIX },
  IN: { text: "Depending on the education system and opportunity: CBSE/ISC/state-board/IB/Cambridge results, entrance-test evidence only where required, university CGPA or percentage, CV, statement and references.", sources: FROM_MATRIX },
  GB: { text: "Depending on the education system and opportunity: GCSE/A-level/Scottish/IB/BTEC or university results, language evidence where required, a statement and references.", sources: FROM_MATRIX },
  US: { text: "Depending on the education system and opportunity: GPA or college results, SAT/ACT/AP only where relevant, essays or statements and recommendations.", sources: FROM_MATRIX },
  CA: { text: "Depending on the education system and opportunity: provincial/IB/Cambridge or university results, language evidence, funding evidence and application documents.", sources: FROM_MATRIX },
  DE: { text: "Depending on the education system and opportunity: accepted school or university credentials, language evidence, credential checks where applicable, funding evidence and motivation documents.", sources: FROM_MATRIX },
  AU: { text: "Depending on the education system and opportunity: accepted school or university credentials, language evidence, financial evidence and application documents.", sources: FROM_MATRIX },
  CN: { text: "Depending on the education system and opportunity: accepted school or university credentials, translations where required, language evidence, study plan and references.", sources: FROM_MATRIX },
};
