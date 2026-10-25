import { z } from "zod";

/** A learning path: an ordered, role-mapped sequence of courses with optional branches and milestones (M14.2). */
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const pathSchema = z.object({
  id,
  title: z.string().trim().min(5),
  summary: z.string().trim().min(100),
  school: z.enum(["ai", "sw", "lead", "career"]),
  roles: z.array(id).min(1),
  steps: z.array(z.object({ course: id, optional: z.boolean().optional(), milestone: z.string().trim().min(10).optional() })).min(3),
  skillsGained: z.array(z.string().regex(/^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/)).min(3),
  proofGenerated: z.array(z.string().trim().min(10)).min(1),
});
export type LearningPath = z.infer<typeof pathSchema>;
