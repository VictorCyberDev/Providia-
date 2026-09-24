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
  /** For "cgpa" steps: the scale to default to (raw value + scale are stored, never converted). */
  scale?: 4 | 5 | 7 | 10;
}

const LEVEL: PlanStep = { id: "level", kind: "level", title: "Education level", question: "Where are you in your studies?", help: "We’ll only ask about documents that matter for your level.", estimate: "10 sec" };
const WAEC_GRADES = ["A1", "B2", "B3", "C4", "C5", "C6", "D7", "E8", "F9"];

const KCSE_GRADES = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "E"];
const NSC: PlanStep = { id: "nsc", kind: "grades", title: "NSC (matric) results", question: "Add your NSC results", help: "Your exam number and the level (1–7) for each subject.", estimate: "Upload or type", gradeScale: ["7", "6", "5", "4", "3", "2", "1"], extraFields: [{ id: "examNo", label: "Exam number" }] };
const CLASS12: PlanStep = { id: "class12", kind: "percent", title: "Class 12 %", question: "What was your Class 12 percentage?", help: "CBSE, ISC or your state board.", estimate: "20 sec", extraFields: [{ id: "roll", label: "Roll number", optional: true }] };
const CUET: PlanStep = { id: "cuet", kind: "score", title: "CUET-UG score", question: "What was your CUET-UG score?", help: "If you sat it. You can skip this.", estimate: "20 sec", optional: true };
const JEE_NEET: PlanStep = { id: "jee-neet", kind: "score", title: "JEE / NEET score", question: "Did you sit JEE or NEET?", help: "Only if you sat one. Check the official page for how your score is reported.", estimate: "20 sec", optional: true, verify: true };
const ALEVELS: PlanStep = { id: "alevels", kind: "grades", title: "A-level grades", question: "What are your A-level grades?", help: "Predicted or achieved, as you’d enter them in UCAS.", estimate: "30 sec", gradeScale: ["A*", "A", "B", "C", "D", "E"] };
const GPA_US: PlanStep = { id: "gpa", kind: "cgpa", title: "GPA", question: "What’s your GPA?", help: "On a 4.0 scale.", estimate: "10 sec", scale: 4 };
const SAT: PlanStep = { id: "sat", kind: "score", title: "SAT score", question: "What was your SAT score?", help: "Optional — many schools are test-optional. ACT is fine too.", estimate: "20 sec", max: 1600, optional: true };
const OSSD: PlanStep = { id: "diploma", kind: "percent", title: "Diploma average", question: "What’s your diploma average?", help: "Your provincial diploma average, as a percentage.", estimate: "20 sec", verify: true };
const ABITUR: PlanStep = { id: "abitur", kind: "score", title: "Abitur grade", question: "What was your Abitur grade?", help: "On the 1.0–4.0 scale, where 1.0 is best.", estimate: "20 sec", max: 4, unit: "grade (1.0 best)", verify: true };
const ATAR: PlanStep = { id: "atar", kind: "score", title: "ATAR", question: "What was your ATAR?", help: "Your rank between 0.00 and 99.95.", estimate: "20 sec", max: 99.95, unit: "ATAR" };
const CN_GRADES: PlanStep = { id: "grades", kind: "percent", title: "School grades", question: "What’s your average grade?", help: "As a percentage from your transcript.", estimate: "20 sec" };

const cgpaStep = (scale: PlanStep["scale"], level: "undergraduate" | "postgraduate", help?: string): PlanStep => ({
  id: "cgpa",
  kind: "cgpa",
  title: level === "postgraduate" ? "Final CGPA" : "Current CGPA",
  question: level === "postgraduate" ? "What was your final CGPA?" : "What’s your current CGPA?",
  help: help ?? "Type it with its scale, exactly as your school reports it. We never convert it for you.",
  estimate: "Type or calculate",
  scale,
});
const classStep = (help = "First Class, Second Class Upper, and so on."): PlanStep => ({ id: "class", kind: "class", title: "Degree class", question: "What class of degree did you get?", help, estimate: "10 sec" });
const transcript: PlanStep = { id: "transcript", kind: "upload-optional", title: "Transcript", question: "Add your transcript", help: "Most postgraduate awards ask for it. Optional for now.", estimate: "Optional now", optional: true, doc: "transcript" };

/**
 * One plan per matrix row (design/requirements-matrix.json → rows[].nationalExams
 * and enterManually). "UG" rows drive both secondary leavers and undergraduates;
 * "PG" rows drive postgraduates. `verify: true` mirrors a matrix cell marked verify.
 */
const PLANS: Record<string, Partial<Record<Level, PlanStep[]>>> = {
  NG: {
    undergraduate: [
      LEVEL,
      { id: "jamb", kind: "score", title: "JAMB score", question: "What was your JAMB score?", help: "From your UTME result slip. Type it; no upload needed.", estimate: "20 sec", max: 400, unit: "UTME score", extraFields: [{ id: "year", label: "Year" }, { id: "reg", label: "Registration number", hint: "Some scholarships ask for it. You can add it later.", optional: true }] },
      { id: "waec", kind: "grades", title: "WAEC / NECO result", question: "Add your WAEC result", help: "Scholarships in Nigeria almost always ask for it.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true, extraFields: [{ id: "examNo", label: "Exam number", optional: true }, { id: "year", label: "Sitting year" }] },
      { id: "cgpa", kind: "cgpa", title: "Current CGPA", question: "What’s your current CGPA?", help: "Type it from your last result. You can add the full transcript later.", estimate: "Type or calculate", scale: 5 },
      { id: "student-id", kind: "upload-optional", title: "Student ID", question: "Add your student ID", help: "Confirms you’re enrolled. Optional for now.", estimate: "Optional now", optional: true, doc: "student-id" },
    ],
    secondary: [
      LEVEL,
      { id: "waec", kind: "grades", title: "WAEC / NECO result", question: "Add your WAEC or NECO result", help: "Five credits including English and Maths are usually needed.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true, extraFields: [{ id: "examNo", label: "Exam number", optional: true }, { id: "year", label: "Sitting year" }] },
      { id: "jamb", kind: "score", title: "JAMB score", question: "What was your JAMB score?", help: "If you’ve sat UTME. You can skip this for now.", estimate: "20 sec", max: 400, unit: "UTME score", optional: true, extraFields: [{ id: "year", label: "Year" }, { id: "reg", label: "Registration number", optional: true }] },
    ],
    postgraduate: [
      LEVEL,
      { id: "cgpa", kind: "cgpa", title: "Final CGPA", question: "What was your final CGPA?", help: "We keep your CGPA and its scale exactly as your school reports them.", estimate: "Type or calculate", scale: 5 },
      { id: "class", kind: "class", title: "Degree class", question: "What class of degree did you get?", help: "First Class, Second Class Upper, and so on.", estimate: "10 sec", extraFields: [{ id: "gradYear", label: "Graduation year" }] },
      transcript,
    ],
  },
  GH: {
    secondary: [
      LEVEL,
      { id: "wassce", kind: "grades", title: "WASSCE result", question: "Add your WASSCE result", help: "Your index number, year and grades.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true, extraFields: [{ id: "index", label: "Index number" }, { id: "year", label: "Year" }] },
    ],
    undergraduate: [
      LEVEL,
      { id: "wassce", kind: "grades", title: "WASSCE result", question: "Add your WASSCE result", help: "Your index number, year and grades.", estimate: "Upload or type", gradeScale: WAEC_GRADES, doc: "waec", verify: true, extraFields: [{ id: "index", label: "Index number" }, { id: "year", label: "Year" }] },
      cgpaStep(undefined, "undergraduate", "Type it from your last result, with its scale."),
    ],
    postgraduate: [LEVEL, classStep("Your class of degree. Scales differ between universities, so pick the one on your certificate."), cgpaStep(undefined, "postgraduate"), transcript],
  },
  KE: {
    secondary: [
      LEVEL,
      { id: "kcse", kind: "grades", title: "KCSE result", question: "Add your KCSE result", help: "Your index number and mean grade.", estimate: "Upload or type", gradeScale: KCSE_GRADES, verify: true, extraFields: [{ id: "index", label: "Index number" }] },
    ],
    undergraduate: [
      LEVEL,
      { id: "kcse", kind: "grades", title: "KCSE result", question: "Add your KCSE result", help: "Your index number and mean grade.", estimate: "Upload or type", gradeScale: KCSE_GRADES, verify: true, extraFields: [{ id: "index", label: "Index number" }] },
      { id: "cgpa", kind: "cgpa", title: "Current GPA", question: "What’s your current GPA?", help: "Type it from your last result, with its scale.", estimate: "Type or calculate" },
    ],
    postgraduate: [LEVEL, classStep(), { id: "percent", kind: "percent", title: "Average %", question: "What was your final average?", help: "As a percentage, if your transcript shows one.", estimate: "20 sec", optional: true }, transcript],
  },
  ZA: {
    secondary: [LEVEL, NSC],
    undergraduate: [LEVEL, NSC, { id: "percent", kind: "percent", title: "University average", question: "What’s your current average?", help: "As a percentage, from your latest results.", estimate: "20 sec" }],
    postgraduate: [LEVEL, { id: "percent", kind: "percent", title: "Average %", question: "What was your final average?", help: "As a percentage. Add “with distinction” if it applies.", estimate: "20 sec" }, transcript],
  },
  IN: {
    secondary: [LEVEL, CLASS12, CUET, JEE_NEET],
    undergraduate: [LEVEL, CLASS12, CUET, JEE_NEET],
    postgraduate: [
      LEVEL,
      cgpaStep(10, "postgraduate", "Your CGPA out of 10, or skip to add a percentage."),
      { id: "percent", kind: "percent", title: "Percentage", question: "What was your final percentage?", help: "If your university reports one.", estimate: "20 sec", optional: true },
      transcript,
    ],
  },
  GB: {
    secondary: [LEVEL, ALEVELS],
    undergraduate: [LEVEL, ALEVELS],
    postgraduate: [LEVEL, { id: "class", kind: "class", title: "Degree class", question: "What class of degree do you have?", help: "1st, 2:1, 2:2…", estimate: "10 sec" }, transcript],
  },
  US: {
    secondary: [LEVEL, GPA_US, SAT],
    undergraduate: [LEVEL, GPA_US, SAT],
    postgraduate: [LEVEL, cgpaStep(4, "postgraduate", "Your GPA on a 4.0 scale."), { id: "gre", kind: "score", title: "GRE score", question: "What was your GRE score?", help: "Only if a programme asks for it. You can skip this.", estimate: "20 sec", optional: true }, transcript],
  },
  CA: {
    secondary: [LEVEL, OSSD],
    undergraduate: [LEVEL, OSSD],
    postgraduate: [LEVEL, cgpaStep(4, "postgraduate", "Your GPA or percentage, as your university reports it."), transcript],
  },
  DE: {
    secondary: [LEVEL, ABITUR],
    undergraduate: [LEVEL, ABITUR],
    postgraduate: [LEVEL, { id: "grade", kind: "score", title: "Final grade", question: "What was your final grade?", help: "On the German 1.0–4.0 scale, where 1.0 is best.", estimate: "20 sec", max: 4, unit: "grade (1.0 best)" }, transcript],
  },
  AU: {
    secondary: [LEVEL, ATAR],
    undergraduate: [LEVEL, ATAR],
    postgraduate: [LEVEL, { ...cgpaStep(7, "postgraduate", "Your GPA out of 7."), title: "GPA", verify: true }, transcript],
  },
  CN: {
    secondary: [LEVEL, CN_GRADES],
    undergraduate: [LEVEL, CN_GRADES],
    postgraduate: [LEVEL, cgpaStep(4, "postgraduate", "Your GPA out of 4, or your average percentage."), transcript],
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
  return PLANS[country]?.[level] ?? generic(level);
}

/** Matrix research date (design/requirements-matrix.json → asOf). */
export const MATRIX_AS_OF = "2026-09-24";

const FROM_MATRIX = "From the Requirements Matrix, with sources.";

/**
 * What applicants in this country usually need (country hub "what you'll usually need"
 * block). Summarised from the origin rows of design/requirements-matrix.json; items the
 * matrix marks verify are phrased as "check the official page", never as fact.
 */
export const USUALLY_NEED: Record<string, { text: string; sources: string }> = {
  NG: { text: "WAEC/NECO, JAMB UTME result, university results + CGPA (5.0 scale), 1–3 recommendation letters, ID.", sources: FROM_MATRIX },
  GH: { text: "WASSCE results (index number, year, grades), degree class or CGPA for postgraduate, CV and statement, 2–3 references.", sources: FROM_MATRIX },
  KE: { text: "KCSE result slip (index number, mean grade), degree class or % for postgraduate, CV + statement, 2–3 references. Grade rules: check the official page.", sources: FROM_MATRIX },
  ZA: { text: "NSC (matric) results with a level per subject, % average for postgraduate, CV + statement, 2–3 references.", sources: FROM_MATRIX },
  IN: { text: "Class 12 board result (roll number, %), CUET-UG where asked, CGPA out of 10 or % for postgraduate, CV + statement, 2–3 references.", sources: FROM_MATRIX },
  GB: { text: "A-level grades or degree class, English at CEFR B2 unless exempt, a personal statement, and 1 reference for UCAS. Postgraduate reference counts vary: check the official page.", sources: FROM_MATRIX },
  US: { text: "High-school diploma or degree, GPA on a 4.0 scale, SAT/ACT or GRE/GMAT where required, an essay or statement, and recommendation letters set by each school.", sources: FROM_MATRIX },
  CA: { text: "Provincial diploma or degree results, IELTS/TOEFL/DET, proof of funds for the study permit, and CV + statement for postgraduate. Reference counts vary: check the official page.", sources: FROM_MATRIX },
  DE: { text: "Final grade on the 1.0–4.0 scale, a German or English certificate by course, credential checks (APS for some countries), and a motivation letter. Funds figure for 2026: check the official page.", sources: FROM_MATRIX },
  AU: { text: "ATAR or GPA, IELTS/TOEFL/PTE, proof of financial capacity, and a GS statement (check the official page). CV and 2 references for some awards.", sources: FROM_MATRIX },
  CN: { text: "Passport, grades, notarised diploma and transcripts with translation, HSK or English by programme, a study plan, and 1–2 teacher or professor letters.", sources: FROM_MATRIX },
};
