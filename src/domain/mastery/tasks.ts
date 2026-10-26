import { z } from "zod";
import { rubricSchema, SKILL_ID, type Rubric } from "./rubric";
import type { AssessmentDef } from "./scorer";

/** Authored mastery content: assessments, projects and work simulations. Validated at load; invalid files are skipped, never half-rendered. */

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const ver = z.string().regex(/^\d+\.\d+\.\d+$/);
const skills = z.array(z.string().regex(SKILL_ID)).min(1).max(6);

const option = z.object({ id: z.string().min(1).max(40), text: z.string().min(1).max(400) });
const itemBase = { id: z.string().regex(/^[a-z0-9_-]{1,40}$/), prompt: z.string().min(5).max(1200), points: z.number().positive().max(10).optional(), explanation: z.string().max(800).optional() };

export const assessmentSchema = z
  .object({
    id: slug,
    version: ver,
    title: z.string().min(3).max(120),
    skills,
    threshold: z.number().min(0.5).max(1),
    items: z
      .array(
        z.discriminatedUnion("type", [
          z.object({ ...itemBase, type: z.literal("mcq"), options: z.array(option).min(2).max(8), correct: z.string() }),
          z.object({ ...itemBase, type: z.literal("multi"), options: z.array(option).min(3).max(8), correct: z.array(z.string()).min(1) }),
          z.object({ ...itemBase, type: z.literal("order"), options: z.array(option).min(3).max(8), correct: z.array(z.string()).min(3) }),
          z.object({ ...itemBase, type: z.literal("numeric"), correct: z.number(), tolerance: z.number().min(0), unit: z.string().max(20).optional() }),
          z.object({ ...itemBase, type: z.literal("short"), accepted: z.array(z.string().min(1).max(120)).min(1), patterns: z.array(z.string().max(200)).max(5).optional() }),
        ]),
      )
      .min(5)
      .max(60),
  })
  .superRefine((a, ctx) => {
    const ids = a.items.map((i) => i.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "duplicate item ids" });
    for (const it of a.items) {
      if (it.type === "mcq" && !it.options.some((o) => o.id === it.correct)) ctx.addIssue({ code: "custom", message: `${it.id}: correct option missing` });
      if ((it.type === "multi" || it.type === "order") && !it.correct.every((c) => it.options.some((o) => o.id === c))) ctx.addIssue({ code: "custom", message: `${it.id}: correct ids must be option ids` });
      if (it.type === "order" && it.correct.length !== it.options.length) ctx.addIssue({ code: "custom", message: `${it.id}: ordering must use every option` });
    }
  });

const input = z.object({ id: slug, title: z.string().min(2).max(120), format: z.enum(["csv", "json", "text", "markdown"]), content: z.string().min(1).max(30_000) });
const field = z.discriminatedUnion("type", [
  z.object({ id: slug, label: z.string().min(2).max(160), type: z.literal("text"), help: z.string().max(400).optional() }),
  z.object({ id: slug, label: z.string().min(2).max(160), type: z.literal("longtext"), help: z.string().max(400).optional() }),
  z.object({ id: slug, label: z.string().min(2).max(160), type: z.literal("number"), help: z.string().max(400).optional() }),
  z.object({ id: slug, label: z.string().min(2).max(160), type: z.literal("select"), options: z.array(option).min(2).max(20), help: z.string().max(400).optional() }),
  z.object({ id: slug, label: z.string().min(2).max(160), type: z.literal("json"), help: z.string().max(400).optional() }),
  /** One choice per row; the answer is a map rowId -> optionId. */
  z.object({ id: slug, label: z.string().min(2).max(160), type: z.literal("mapping"), rows: z.array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,40}$/), label: z.string().min(1).max(600) })).min(2).max(30), options: z.array(option).min(2).max(20), help: z.string().max(400).optional() }),
]);
export type TaskField = z.infer<typeof field>;

export const simulationSchema = z
  .object({
    id: slug,
    version: ver,
    title: z.string().min(3).max(120),
    summary: z.string().min(20).max(400),
    skills,
    estimatedMinutes: z.number().int().min(10).max(240),
    /** Every dataset in a simulation is authored and invented. The UI says so. */
    syntheticNotice: z.string().min(20).max(300),
    scenario: z.string().min(50).max(4000),
    stages: z
      .array(z.object({ id: slug, title: z.string().min(2).max(120), brief: z.string().min(20).max(3000), inputs: z.array(input).max(4).default([]), fields: z.array(field).min(1).max(8) }))
      .min(2)
      .max(6),
    rubric: rubricSchema,
  })
  .superRefine((s, ctx) => {
    const stageIds = s.stages.map((x) => x.id);
    if (new Set(stageIds).size !== stageIds.length) ctx.addIssue({ code: "custom", message: "duplicate stage ids" });
    const known = new Set(s.stages.flatMap((st) => st.fields.map((f) => `${st.id}.${f.id}`)));
    for (const c of s.rubric.checks) {
      const root = c.path.replace(/\[\*\]/g, "");
      if (!known.has(root.split(".").slice(0, 2).join("."))) ctx.addIssue({ code: "custom", message: `check ${c.id} points at unknown field ${c.path}` });
    }
  });
export type Simulation = z.infer<typeof simulationSchema>;

export const projectSchema = z
  .object({
    id: slug,
    version: ver,
    title: z.string().min(3).max(120),
    summary: z.string().min(20).max(400),
    skills,
    estimatedHours: z.number().min(1).max(60),
    brief: z.string().min(50).max(5000),
    expectedOutputs: z.array(z.string().min(5).max(300)).min(1).max(8),
    /** Which of the fixed submission slots the rubric reads: `document` (markdown), `results` (JSON text), links, optional file. */
    allowFile: z.boolean().default(true),
    rubric: rubricSchema,
  })
  .superRefine((p, ctx) => {
    for (const c of p.rubric.checks) if (!/^(document|results|links)(\.|$|\[)/.test(c.path)) ctx.addIssue({ code: "custom", message: `project check ${c.id} must read document, results or links` });
  });
export type Project = z.infer<typeof projectSchema>;

/**
 * `project` and `simulation` are authored mastery tasks (content/simulations). `course_project` and `course_simulation` are the
 * applied tasks of a course (content/courses): the task id encodes the course version (see course-tasks.ts), so acceptance is bound to it.
 */
export type TaskKind = "project" | "simulation" | "course_project" | "course_simulation";
export const COURSE_TASK_KINDS = ["course_project", "course_simulation"] as const;
export const isCourseKind = (k: string): k is (typeof COURSE_TASK_KINDS)[number] => k === "course_project" || k === "course_simulation";
export interface TaskRef { kind: TaskKind; id: string; version: string; title: string; skills: string[]; rubric: Rubric }

export const asAssessmentDef = (a: z.infer<typeof assessmentSchema>): AssessmentDef => a as AssessmentDef;
