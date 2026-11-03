import type { AcademicResult, ResultSystem } from "../context/types";
import { academicSystemFor } from "./registry";
import type { EducationLevel } from "../context/types";

/** Degree classes, best first. UK-style; other systems use "grade"/"custom". */
export const DEGREE_CLASSES = ["First", "2:1", "2:2", "Third", "Pass"] as const;
const CLASS_ALIASES: Record<string, (typeof DEGREE_CLASSES)[number]> = {
  first: "First", "1st": "First", "first class": "First", "1": "First",
  "2:1": "2:1", "upper second": "2:1", "second class upper": "2:1", "2.1": "2:1",
  "2:2": "2:2", "lower second": "2:2", "second class lower": "2:2", "2.2": "2:2",
  third: "Third", "3rd": "Third", pass: "Pass",
};
export const normaliseDegreeClass = (raw: string) => CLASS_ALIASES[raw.trim().toLowerCase()] ?? null;

export interface ResultInput {
  system: ResultSystem;
  rawValue?: number;
  rawScale?: number;
  classLabel?: string;
  institutionId?: string;
  educationCountry?: string;
  source?: AcademicResult["source"];
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/** The exact words for the result as the institution reports it. No conversion, ever. */
export function displayLabel(r: Pick<AcademicResult, "system" | "rawValue" | "rawScale" | "classLabel">): string {
  switch (r.system) {
    case "cgpa": return `CGPA ${fmt(r.rawValue ?? 0)} / ${r.rawScale ?? "?"}`;
    case "gpa": return `GPA ${fmt(r.rawValue ?? 0)} / ${r.rawScale ?? "?"}`;
    case "percentage": return `${fmt(r.rawValue ?? 0)}%`;
    case "atar": return `ATAR ${fmt(r.rawValue ?? 0)}`;
    case "abitur": return `Abitur ${fmt(r.rawValue ?? 0)} (1.0 is best)`;
    case "degree_class": return r.classLabel ? `${r.classLabel} degree` : "Degree classification";
    case "grade": return `Final grade ${fmt(r.rawValue ?? 0)}${r.rawScale ? ` / ${r.rawScale}` : ""}`;
    default: return r.rawValue !== undefined ? `${fmt(r.rawValue)}${r.rawScale ? ` / ${r.rawScale}` : ""}` : "Result";
  }
}

export type ResultCheck = { ok: true; result: AcademicResult } | { ok: false; reason: string };

/** Validate and build a result. Rejects impossible values (a 6.1 on a 5.0 scale) instead of clamping them. */
export function makeAcademicResult(input: ResultInput): ResultCheck {
  const { system, rawValue, rawScale } = input;
  if (system === "degree_class") {
    const cls = input.classLabel ? normaliseDegreeClass(input.classLabel) : null;
    if (!cls) return { ok: false, reason: "Pick the class on your certificate." };
    return { ok: true, result: { system, classLabel: cls, displayLabel: displayLabel({ system, classLabel: cls }), ...base(input) } };
  }
  if (typeof rawValue !== "number" || !Number.isFinite(rawValue) || rawValue < 0) return { ok: false, reason: "Enter a number." };
  const scale = system === "percentage" ? 100 : system === "atar" ? 99.95 : system === "abitur" ? 4 : rawScale;
  if (scale === undefined && (system === "gpa" || system === "cgpa")) return { ok: false, reason: "Add the scale your school uses (for example 5.0 or 4.0)." };
  if (scale !== undefined && rawValue > scale) return { ok: false, reason: `That is above the top of the ${scale} scale.` };
  if (system === "abitur" && rawValue < 1) return { ok: false, reason: "The best Abitur grade is 1.0." };
  const r: AcademicResult = { system, rawValue, ...(scale !== undefined ? { rawScale: scale } : {}), displayLabel: "", ...base(input) };
  r.displayLabel = displayLabel(r);
  return { ok: true, result: r };
}

function base(i: ResultInput) {
  return {
    ...(i.institutionId ? { institutionId: i.institutionId } : {}),
    ...(i.educationCountry ? { educationCountry: i.educationCountry } : {}),
    source: i.source ?? ("user" as const),
    verified: false,
  };
}

/** Legacy `profile.cgpa` {value, scale} -> a result in the right vocabulary for the education country. */
export function resultFromLegacyCgpa(cgpa: { value: number; scale: number } | null | undefined, country: string | null | undefined, level?: EducationLevel | ""): AcademicResult | undefined {
  if (!cgpa) return undefined;
  const term = academicSystemFor(country, level).level.result;
  const system: ResultSystem = term === "gpa" ? "gpa" : "cgpa";
  const r = makeAcademicResult({ system, rawValue: cgpa.value, rawScale: cgpa.scale, ...(country ? { educationCountry: country } : {}) });
  return r.ok ? r.result : undefined;
}

export type MinimumVerdict = "meets" | "below" | "cannot_compare";

/**
 * Compare a result with an opportunity minimum. Only compares like with like (same system, same scale);
 * otherwise says "cannot_compare" so the UI asks or points at the official page rather than guessing.
 */
export function meetsMinimum(result: AcademicResult | undefined, minimum: { value: number; scale: number } | undefined): MinimumVerdict {
  if (!result || !minimum || result.rawValue === undefined) return "cannot_compare";
  if (result.system !== "gpa" && result.system !== "cgpa") return "cannot_compare";
  if (result.rawScale !== minimum.scale) return "cannot_compare";
  return result.rawValue >= minimum.value ? "meets" : "below";
}

/** Class ordering for "2:1 or above" style minimums. */
export function degreeClassAtLeast(have: string, need: string): boolean | null {
  const a = normaliseDegreeClass(have);
  const b = normaliseDegreeClass(need);
  if (!a || !b) return null;
  return DEGREE_CLASSES.indexOf(a) <= DEGREE_CLASSES.indexOf(b);
}

/** German-style: lower is better. */
export const gradeAtLeast = (have: number, need: number, lowerIsBetter: boolean) => (lowerIsBetter ? have <= need : have >= need);
