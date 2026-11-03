import type { EducationLevel, ResultSystem } from "../context/types";

/**
 * AcademicSystemRegistry: country gives a DEFAULT, never absolute truth.
 * It wraps (does not replace) src/data/matrix.ts, which still drives the onboarding questions.
 * Each entry says what the country's qualifications are called, how results are normally reported,
 * and how sure we are. `certainty: "check"` means the research marks it verify: say "Check the official page".
 */
export interface LevelSystem {
  /** Qualification names, e.g. "WAEC / NECO". */
  nationalExams: string[];
  /** The result a student normally reports at this level. */
  result: ResultSystem;
  /** The word the student uses for it: "CGPA", "GPA", "Final grade". */
  resultTerm: string;
  /** Scales seen in this country, most common first. Empty for non-numeric systems. */
  scales: number[];
  /** True when a LOWER number is better (German 1.0 best). */
  lowerIsBetter?: boolean;
  /** Typical academic documents for this level. */
  documents: string[];
}

export interface AcademicSystem {
  country: string;
  name: string;
  region: "africa" | "asia" | "europe" | "americas" | "oceania";
  levels: Record<EducationLevel, LevelSystem>;
  certainty: "confirmed" | "check";
  source: { name: string; checkedAt: string };
}

const CHECKED = "2026-09-24"; // matrix research date, src/data/matrix.ts MATRIX_AS_OF
const SRC = { name: "Providia requirements matrix", checkedAt: CHECKED };

const sec = (nationalExams: string[], documents: string[], extra: Partial<LevelSystem> = {}): LevelSystem => ({ nationalExams, result: "grade", resultTerm: "Grades", scales: [], documents, ...extra });
const ug = (resultTerm: string, result: ResultSystem, scales: number[], documents = ["transcript", "student-id"], extra: Partial<LevelSystem> = {}): LevelSystem => ({ nationalExams: [], result, resultTerm, scales, documents, ...extra });

const SYSTEMS: AcademicSystem[] = [
  {
    country: "NG", name: "Nigeria", region: "africa", certainty: "confirmed", source: SRC,
    levels: {
      secondary: sec(["WAEC / NECO", "JAMB UTME"], ["waec", "jamb"]),
      undergraduate: { ...ug("CGPA", "cgpa", [5, 4], ["waec", "jamb", "transcript", "student-id"]), nationalExams: ["WAEC / NECO", "JAMB UTME"] },
      postgraduate: ug("CGPA", "cgpa", [5, 4], ["transcript", "cv"]),
    },
  },
  {
    country: "GH", name: "Ghana", region: "africa", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["WASSCE"], ["waec"]),
      undergraduate: { ...ug("GPA", "gpa", [4, 5], ["waec", "transcript"]), nationalExams: ["WASSCE"] },
      postgraduate: ug("GPA", "gpa", [4, 5], ["transcript", "cv"]),
    },
  },
  {
    country: "KE", name: "Kenya", region: "africa", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["KCSE"], ["kcse"]),
      undergraduate: { ...ug("GPA", "gpa", [4], ["kcse", "transcript"]), nationalExams: ["KCSE"] },
      postgraduate: ug("Degree class or average", "degree_class", [], ["transcript", "cv"]),
    },
  },
  {
    country: "ZA", name: "South Africa", region: "africa", certainty: "confirmed", source: SRC,
    levels: {
      secondary: sec(["NSC (matric)"], ["nsc"], { scales: [7] }),
      undergraduate: { ...ug("Average (%)", "percentage", [100], ["nsc", "transcript"]), nationalExams: ["NSC (matric)"] },
      postgraduate: ug("Average (%)", "percentage", [100], ["transcript", "cv"]),
    },
  },
  {
    country: "IN", name: "India", region: "asia", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["Class XII (CBSE / ISC / state board)", "CUET-UG (if taken)", "JEE / NEET (if taken)"], ["class12-marksheet"], { result: "percentage", resultTerm: "Marks (%)", scales: [100] }),
      undergraduate: { ...ug("Marks (%)", "percentage", [100], ["class12-marksheet", "transcript"]), nationalExams: ["Class XII", "CUET-UG (if taken)", "JEE / NEET (if taken)"] },
      postgraduate: ug("CGPA or percentage", "cgpa", [10, 100], ["transcript", "cv"]),
    },
  },
  {
    country: "GB", name: "United Kingdom", region: "europe", certainty: "confirmed", source: SRC,
    levels: {
      secondary: sec(["A-levels"], ["a-level-results"]),
      undergraduate: { ...ug("Degree classification", "degree_class", [], ["transcript"]), nationalExams: ["A-levels"] },
      postgraduate: ug("Degree classification", "degree_class", [100], ["transcript", "cv"]),
    },
  },
  {
    country: "US", name: "United States", region: "americas", certainty: "confirmed", source: SRC,
    levels: {
      secondary: sec(["SAT / ACT (optional)"], ["hs-transcript"], { result: "gpa", resultTerm: "GPA", scales: [4] }),
      undergraduate: ug("GPA", "gpa", [4], ["transcript"], { nationalExams: ["SAT / ACT (optional)"] }),
      postgraduate: ug("GPA", "gpa", [4], ["transcript", "cv"], { nationalExams: ["GRE (where asked)"] }),
    },
  },
  {
    country: "CA", name: "Canada", region: "americas", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["Provincial diploma"], ["hs-transcript"], { result: "percentage", resultTerm: "Diploma average (%)", scales: [100] }),
      undergraduate: ug("Diploma average or GPA", "percentage", [100, 4], ["transcript"]),
      postgraduate: ug("GPA or percentage", "gpa", [4, 100], ["transcript", "cv"]),
    },
  },
  {
    country: "DE", name: "Germany", region: "europe", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["Abitur"], ["abitur-certificate"], { result: "abitur", resultTerm: "Abitur grade", scales: [4], lowerIsBetter: true }),
      undergraduate: ug("Final grade", "grade", [4], ["transcript"], { lowerIsBetter: true, nationalExams: ["Abitur"] }),
      postgraduate: ug("Final grade", "grade", [4], ["transcript", "cv"], { lowerIsBetter: true }),
    },
  },
  {
    country: "AU", name: "Australia", region: "oceania", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["ATAR"], ["school-results"], { result: "atar", resultTerm: "ATAR", scales: [99.95] }),
      undergraduate: ug("GPA or WAM", "gpa", [7, 100], ["transcript"], { nationalExams: ["ATAR"] }),
      postgraduate: ug("GPA or WAM", "gpa", [7, 100], ["transcript", "cv"]),
    },
  },
  {
    country: "CN", name: "China", region: "asia", certainty: "check", source: SRC,
    levels: {
      secondary: sec(["School grades"], ["school-results"], { result: "percentage", resultTerm: "Average (%)", scales: [100] }),
      undergraduate: ug("GPA or percentage", "percentage", [100, 4], ["transcript"]),
      postgraduate: ug("GPA or percentage", "gpa", [4, 100], ["transcript", "cv"]),
    },
  },
];

const BY_COUNTRY = new Map(SYSTEMS.map((s) => [s.country, s]));

/** Generic fallback: unknown country must never crash and never invent a national exam. */
const GENERIC_LEVEL = (level: EducationLevel): LevelSystem =>
  level === "secondary"
    ? { nationalExams: [], result: "grade", resultTerm: "Grades", scales: [], documents: ["school-results"] }
    : { nationalExams: [], result: "custom", resultTerm: "Grade average", scales: [], documents: ["transcript"] };

export interface ResolvedAcademicSystem {
  country: string | null;
  name: string;
  level: LevelSystem;
  /** "country" = we know this country; "generic" = fallback. Never claim more than this. */
  coverage: "country" | "generic";
  certainty: "confirmed" | "check";
  source?: { name: string; checkedAt: string };
}

export function academicSystemFor(country: string | null | undefined, level: EducationLevel | "" | undefined): ResolvedAcademicSystem {
  const lv: EducationLevel = level || "undergraduate";
  const sys = country ? BY_COUNTRY.get(country.toUpperCase()) : undefined;
  if (!sys) return { country: country || null, name: "your country", level: GENERIC_LEVEL(lv), coverage: "generic", certainty: "check" };
  return { country: sys.country, name: sys.name, level: sys.levels[lv], coverage: "country", certainty: sys.certainty, source: sys.source };
}

/** Exams applicants are normally asked for. Optional / "if taken" / "where asked" exams are listed for information, never required. */
export const expectedExams = (l: LevelSystem): string[] => l.nationalExams.filter((e) => !/\((optional|if taken|where asked)\)/.test(e));

export const coveredCountries = (): string[] => SYSTEMS.map((s) => s.country);
export const academicSystems = (): readonly AcademicSystem[] => SYSTEMS;

/**
 * Local label for a conceptual document type. The semantic id (`academic_result`) never changes;
 * only the words the student sees do. Unknown country -> neutral label.
 */
const LOCAL_RESULT_LABEL: Record<string, string> = {
  NG: "WAEC / NECO result",
  GH: "WASSCE result",
  KE: "KCSE result slip",
  ZA: "NSC (matric) results",
  IN: "Class XII marksheet",
  GB: "A-level results",
  US: "High school transcript",
  CA: "High school transcript",
  DE: "Abitur certificate",
  AU: "ATAR / school results",
  CN: "School results",
};

export function localDocumentLabel(type: "academic_result" | "academic_transcript" | "student_id", country: string | null | undefined, level?: EducationLevel | ""): string {
  if (type === "student_id") return "Student ID";
  if (type === "academic_transcript") return level === "secondary" ? "School results" : "Transcript";
  return (country && LOCAL_RESULT_LABEL[country.toUpperCase()]) || "School-leaving results";
}
