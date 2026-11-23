import { z } from "zod";
import { courseSchema, type Course } from "./course";

/**
 * Separate, versioned short-course contract. Full-course courseSchema remains
 * unchanged; all original slugs, content hashes, progress and certificates keep
 * their historical interpretation.
 *
 * A short course is still structurally a Course: server scoring, projects,
 * completion and certificates reuse the same authoritative infrastructure.
 */
const legacyModule = courseSchema.shape.modules.element;
const visual = z.object({
  src: z.string().min(2).refine(v => (v.startsWith("/") && !v.startsWith("//")) || v.startsWith("https://"), "visual requires safe source"),
  alt: z.string().min(30),
  textAlternative: z.string().min(80),
  rights: z.string().min(20),
});
const shortModule = legacyModule.extend({
  lessons: z.array(legacyModule.shape.lessons.element).min(1).max(7),
  visual,
});
const legacyAssessment = courseSchema.shape.assessment;
const legacyProject = courseSchema.shape.project;

export const shortCourseSchema = courseSchema.extend({
  format: z.literal("short-v1"),
  estimatedHours: z.number().min(0.5).max(1.5),
  modules: z.array(shortModule).min(1).max(3),
  assessment: legacyAssessment.extend({
    items: z.array(legacyAssessment.shape.items.element).min(5).max(12),
  }),
  project: legacyProject.extend({
    estimatedHours: z.number().min(0.25).max(2),
  }),
  completion: courseSchema.shape.completion.extend({
    projectRequired: z.literal(true),
  }),
}).superRefine((c, ctx) => {
  const lessons = c.modules.flatMap(m => m.lessons);
  if (lessons.length < 3 || lessons.length > 7) {
    ctx.addIssue({ code: "custom", path: ["modules"], message: "Short course needs 3–7 actual lessons." });
  }
  const minutes = lessons.reduce((n, l) => n + l.minutes, 0);
  if (minutes < 30 || minutes > 90) {
    ctx.addIssue({ code: "custom", path: ["modules"], message: "Short-course lesson time must total 30–90 minutes." });
  }
  if (Math.abs(c.estimatedHours * 60 - minutes) > 15) {
    ctx.addIssue({ code: "custom", path: ["estimatedHours"], message: "Duration estimate must match the lesson plan." });
  }
  const moduleIds = new Set(c.modules.map(m => m.id));
  for (const item of c.assessment.items) {
    if (!moduleIds.has(item.module)) ctx.addIssue({ code: "custom", path: ["assessment"], message: "Assessment must reference an existing module." });
  }
});

export type ShortCourse = z.infer<typeof shortCourseSchema>;
// Any short-course contract retains every field used by Course services.
export type AnyCourse = Course | ShortCourse;

export function validateAnyCourse(raw: unknown) {
  if (raw && typeof raw === "object" && "format" in raw) {
    return shortCourseSchema.safeParse(raw);
  }
  return courseSchema.safeParse(raw);
}
