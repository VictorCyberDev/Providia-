/**
 * Requirements Matrix → onboarding plan (Matrix board: "How this drives onboarding").
 * Country (from IP, confirmed) + education level pick one matrix row; only that
 * row's exam & results questions are asked, one per screen. Destination columns
 * (English, funds, statements, references) are deferred to the Application Workspace.
 *
 * Source data: design/requirements-matrix.json. Cells marked `verify` must show
 * "Check the official page" to users and are never presented as fact.
 */
import type { Level } from "./types";

export type StepKind = "level" | "score" | "grades" | "cgpa" | "percent" | "class" | "upload-optional";

export interface PlanStep {
  id: string; // stable key stored in profile.exams / skipped
  kind: StepKind;
  title: string; // plan list label, e.g. "JAMB score"
  question: string; // screen H1
  help: string; // screen sub-copy
  estimate: string; // "20 sec" | "Upload or type" | "Optional now"
  optional?: boolean;
  /** For "score" steps. */
  max?: number;
  unit?: string;
  extraFields?: Array<{ id: string; label: string; hint?: string; optional?: boolean }>;
  /** For "grades" steps: grade scale options. */
  gradeScale?: string[];
  /** For uploads: document type key (src/data/doc-types.ts). */
  doc?: string;
  verify?: boolean; // matrix cell marked verify
}

const LEVEL: PlanStep = { id: "level", kind: "level", title: "Education level", question: "Where are you in your studies?", help: "We’ll only ask about documents that matter for your level.", estimate: "10 sec" };
const WAEC_GRADES = ["A1", "B2", "B3", "C4", "C5", "C6", "D7", "E8", "F9"];

const PLANS: Record<string, Partial<Record<Level, PlanStep[]>>> = {
  NG: {
    undergraduate: [
      LEVEL,
      { id: "jamb", kind: "score", title: "JAMB score", question: "What was your JAMB score?", help: "From your UTME result slip. Type it; no upload needed.", estimate: "20 sec", max: 400, unit: "UTME score", extraFields: [{ id: "year", label: "Year" }, { id: "reg", label: "Registration number", hint: "Some scholarships ask for it. You can add it later.", optional: true }] },
      { id: "waec", kind: "grades", title: "WAEC / NECO result", question: "Add your WAEC result", help: "Scholarships in Nigeria almost always ask for it.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true },
      { id: "cgpa", kind: "cgpa", title: "Current CGPA", question: "What’s your current CGPA?", help: "Type it from your last result. You can add the full transcript later.", estimate: "Type or calculate" },
      { id: "student-id", kind: "upload-optional", title: "Student ID", question: "Add your student ID", help: "Confirms you’re enrolled. Optional for now.", estimate: "Optional now", optional: true, doc: "student-id" },
    ],
    secondary: [
      LEVEL,
      { id: "waec", kind: "grades", title: "WAEC / NECO result", question: "Add your WAEC or NECO result", help: "Five credits including English and Maths are usually needed.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true },
      { id: "jamb", kind: "score", title: "JAMB score", question: "What was your JAMB score?", help: "If you’ve sat UTME. You can skip this for now.", estimate: "20 sec", max: 400, unit: "UTME score", optional: true },
    ],
    postgraduate: [
      LEVEL,
      { id: "cgpa", kind: "cgpa", title: "Final CGPA", question: "What was your final CGPA?", help: "We keep your CGPA and its scale exactly as your school reports them.", estimate: "Type or calculate" },
      { id: "class", kind: "class", title: "Degree class", question: "What class of degree did you get?", help: "First Class, Second Class Upper, and so on.", estimate: "10 sec" },
      { id: "transcript", kind: "upload-optional", title: "Transcript", question: "Add your transcript", help: "Most postgraduate awards ask for it. Optional for now.", estimate: "Optional now", optional: true, doc: "transcript" },
    ],
  },
  GH: {
    undergraduate: [
      LEVEL,
      { id: "wassce", kind: "grades", title: "WASSCE result", question: "Add your WASSCE result", help: "Your index number, year and grades.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true, extraFields: [{ id: "index", label: "Index number" }] },
      { id: "cgpa", kind: "cgpa", title: "Current CGPA", question: "What’s your current CGPA?", help: "Type it from your last result.", estimate: "Type or calculate" },
    ],
  },
  KE: {
    undergraduate: [
      LEVEL,
      { id: "kcse", kind: "grades", title: "KCSE result", question: "Add your KCSE result", help: "Your index number and mean grade.", estimate: "Upload or type", gradeScale: ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "E"], verify: true },
      { id: "cgpa", kind: "cgpa", title: "Current GPA", question: "What’s your current GPA?", help: "Type it from your last result.", estimate: "Type or calculate" },
    ],
  },
  IN: {
    undergraduate: [
      LEVEL,
      { id: "class12", kind: "percent", title: "Class 12 %", question: "What was your Class 12 percentage?", help: "CBSE, ISC or your state board.", estimate: "20 sec" },
      { id: "cuet", kind: "score", title: "CUET-UG score", question: "What was your CUET-UG score?", help: "If you sat it. You can skip this.", estimate: "20 sec", optional: true, verify: true },
    ],
  },
  GB: {
    undergraduate: [LEVEL, { id: "alevels", kind: "grades", title: "A-level grades", question: "What are your A-level grades?", help: "Predicted or achieved.", estimate: "30 sec", gradeScale: ["A*", "A", "B", "C", "D", "E"] }],
    postgraduate: [LEVEL, { id: "class", kind: "class", title: "Degree class", question: "What class of degree do you have?", help: "1st, 2:1, 2:2…", estimate: "10 sec" }],
  },
  US: {
    undergraduate: [LEVEL, { id: "gpa", kind: "cgpa", title: "GPA", question: "What’s your GPA?", help: "On a 4.0 scale.", estimate: "10 sec" }, { id: "sat", kind: "score", title: "SAT score", question: "What was your SAT score?", help: "Optional — many schools are test-optional.", estimate: "20 sec", max: 1600, optional: true }],
  },
};

/** Fallback for any country/level we haven't mapped: typed-first, uploads optional. */
function generic(level: Level): PlanStep[] {
  if (level === "secondary") return [LEVEL, { id: "school-results", kind: "percent", title: "School results", question: "What’s your latest average?", help: "A percentage or grade average is fine.", estimate: "20 sec" }];
  return [
    LEVEL,
    { id: "cgpa", kind: "cgpa", title: level === "postgraduate" ? "Final CGPA" : "Current CGPA", question: "What’s your CGPA or grade average?", help: "Type it with its scale. We never convert it for you.", estimate: "Type or calculate" },
    { id: "transcript", kind: "upload-optional", title: "Transcript", question: "Add your transcript", help: "Optional for now.", estimate: "Optional now", optional: true, doc: "transcript" },
  ];
}

export function onboardingPlan(country: string, level: Level): PlanStep[] {
  return PLANS[country]?.[level] ?? PLANS[country]?.undergraduate?.filter((s) => level !== "secondary" || s.id === "level") ?? generic(level);
}

/** What applicants in this country usually need (country hub "what you'll usually need" block). */
export const USUALLY_NEED: Record<string, { text: string; sources: string }> = {
  NG: { text: "WAEC/NECO, JAMB UTME result, university results + CGPA (5.0 scale), 1–3 recommendation letters, ID.", sources: "From the Requirements Matrix, with sources." },
  GH: { text: "WASSCE results (index number), degree class or CGPA, CV and statement for postgraduate, 2–3 references.", sources: "From the Requirements Matrix, with sources." },
  KE: { text: "KCSE result slip (mean grade), degree class for postgraduate, CV + statement, 2–3 references.", sources: "From the Requirements Matrix, with sources." },
};
