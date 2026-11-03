import type { EducationLevel } from "../context/types";
import { academicSystemFor } from "./registry";

/**
 * What a component needs to render the "add your result" experience, without any country checks of its own.
 * `scale` options come from the registry; the calculator offers 4.0/5.0 grade points only where that makes sense.
 */
export interface ResultExperience {
  term: string; // "CGPA" | "GPA" | "Final grade" | ...
  helper: string;
  system: "gpa" | "cgpa" | "percentage" | "degree_class" | "atar" | "abitur" | "grade" | "custom";
  scales: number[];
  defaultScale?: number;
  /** True when the course-by-course calculator is meaningful (grade-point systems only). */
  calculator: boolean;
  lowerIsBetter: boolean;
}

export function resultExperience(country: string | null | undefined, level: EducationLevel | "" | undefined): ResultExperience {
  const { level: l } = academicSystemFor(country, level);
  const gradePoints = (l.result === "gpa" || l.result === "cgpa") && l.scales.some((s) => s <= 10);
  const point = l.scales.filter((s) => s <= 10);
  return {
    term: l.resultTerm,
    helper: `Enter it exactly as your school reports it. Providia keeps your ${l.resultTerm} and its scale, and never converts it for you.`,
    system: l.result,
    scales: l.scales,
    ...(point[0] !== undefined ? { defaultScale: point[0] } : {}),
    calculator: gradePoints,
    lowerIsBetter: Boolean(l.lowerIsBetter),
  };
}

/** Contextual prompt: "Add your GPA to check Scholarship X". */
export function resultPrompt(country: string | null | undefined, level: EducationLevel | "" | undefined, opportunityTitle?: string): { title: string; explanation: string } {
  const exp = resultExperience(country, level);
  return {
    title: `Add your ${exp.term}`,
    explanation: opportunityTitle
      ? `${opportunityTitle} has an academic requirement. Add your ${exp.term} so Providia can check whether you meet it.`
      : `Your ${exp.term} helps Providia check academic eligibility and rank opportunities for you.`,
  };
}
