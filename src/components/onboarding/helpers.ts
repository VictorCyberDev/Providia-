"use client";
import { getOpportunities, matchScore } from "@/data";
import type { PlanStep } from "@/data/matrix";
import type { Profile } from "@/lib/store";

/**
 * Compress a photo on the device to about 300 KB before it's stored (n15: weak networks).
 * PDFs and anything we can't decode are kept as they are.
 */
export async function compressImage(file: File, target = 300_000): Promise<{ blob: Blob; compressed: boolean }> {
  if (!file.type.startsWith("image/") || file.size <= target || typeof createImageBitmap === "undefined") return { blob: file, compressed: false };
  try {
    const bmp = await createImageBitmap(file);
    let scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    let best: Blob | null = null;
    for (let pass = 0; pass < 4; pass++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      for (const q of [0.82, 0.7, 0.58, 0.46]) {
        const b = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
        if (!b) continue;
        best = !best || b.size < best.size ? b : best;
        if (b.size <= target) return { blob: b, compressed: true };
      }
      scale *= 0.75;
    }
    bmp.close?.();
    return best && best.size < file.size ? { blob: best, compressed: true } : { blob: file, compressed: false };
  } catch {
    return { blob: file, compressed: false };
  }
}

export const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

export interface ReadGrade {
  subject: string;
  grade: string;
  /** Low-confidence read → amber, must be confirmed (n15). */
  unsure?: boolean;
  /** Manual entry: a subject the person typed in. */
  custom?: boolean;
}

/** Simulated OCR result (demo build — nothing is actually read from the image). */
export function simulatedRead(step: PlanStep): ReadGrade[] {
  const scale = step.gradeScale ?? [];
  if (step.id === "waec" || step.id === "wassce")
    return [
      { subject: "English Language", grade: "B2" },
      { subject: "Mathematics", grade: "A1" },
      { subject: "Physics", grade: "A1" },
      { subject: "Chemistry", grade: "B3", unsure: true },
      { subject: "Biology", grade: "B2" },
      { subject: "Further Maths", grade: "A1" },
    ];
  const pick = (i: number) => scale[Math.min(i, scale.length - 1)] ?? "";
  const subjects = step.id === "kcse" ? ["English", "Kiswahili", "Mathematics", "Chemistry", "Physics", "Biology"] : ["Mathematics", "Physics", "Chemistry"];
  return subjects.map((s, i) => ({ subject: s, grade: pick([0, 2, 1, 3, 1, 0][i] ?? 1), unsure: i === 3 }));
}

export function defaultManualSubjects(step: PlanStep): ReadGrade[] {
  if (step.id === "waec" || step.id === "wassce") return ["English Language", "Mathematics", "Physics", "Chemistry", "Biology"].map((s) => ({ subject: s, grade: "" }));
  if (step.id === "kcse") return ["English", "Kiswahili", "Mathematics"].map((s) => ({ subject: s, grade: "" }));
  return ["", "", ""].map((s) => ({ subject: s, grade: "", custom: true }));
}

/** Onboarding step: a matrix step, or the course question matching needs. */
export type OnbStep = Omit<PlanStep, "kind"> & { kind: PlanStep["kind"] | "course" };

/**
 * Matches need a course or field (the matrix only covers exams), so ask it right after the level.
 */
export function withCourse(plan: PlanStep[], level: string): OnbStep[] {
  const course: OnbStep = {
    id: "course",
    kind: "course",
    title: level === "secondary" ? "What you want to study" : "Course of study",
    question: level === "secondary" ? "What would you like to study?" : "What are you studying?",
    help: "We use it to match scholarships for your field. Pick at least one area.",
    estimate: "15 sec",
  };
  const i = plan.findIndex((s) => s.kind === "level");
  return i < 0 ? [course, ...plan] : [...plan.slice(0, i + 1), course, ...plan.slice(i + 1)];
}

/** Is a plan step answered in the profile? */
export function stepDone(step: OnbStep, p: Profile, hasDoc: (type: string) => boolean): boolean {
  switch (step.kind) {
    case "course":
      return !!(p.course || p.fields.length);
    case "level":
      return !!p.level;
    case "cgpa":
      return !!p.cgpa;
    case "upload-optional":
      return step.doc ? hasDoc(step.doc) : false;
    case "grades":
      return !!p.exams[step.id]?.grades?.length || (step.doc ? hasDoc(step.doc) : false);
    default:
      return !!p.exams[step.id]?.score;
  }
}

/** Scholarships this profile already fits (never counting Warning listings). */
export function matchCount(p: Profile): number {
  const mp = { country: p.country, level: p.level, course: p.course, fields: p.fields, cgpa: p.cgpa };
  return getOpportunities().filter((o) => o.trust !== "warning" && matchScore(o, mp).score >= 60).length;
}
