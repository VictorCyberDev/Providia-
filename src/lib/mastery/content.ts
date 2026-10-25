import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assessmentSchema, projectSchema, simulationSchema, asAssessmentDef, type Project, type Simulation } from "@/domain/mastery/tasks";
import type { AssessmentDef } from "@/domain/mastery/scorer";
import type { LoadedTask } from "./service";

/**
 * Server-side access to authored mastery content (content/simulations). Files that fail validation are skipped, never half-rendered.
 * Needs `outputFileTracingIncludes` for content/simulations/** (see docs/integration/mastery.md). Never import from a client component:
 * the definitions carry answer keys.
 */
const root = () => join(process.cwd(), "content/simulations");

function loadDir<T>(dir: string, parse: (raw: unknown) => { success: boolean; data?: T }, idOf: (t: T) => string): T[] {
  if (!existsSync(dir)) return [];
  const out: T[] = [];
  for (const f of readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(".json"))) {
    try {
      const r = parse(JSON.parse(readFileSync(join(dir, f.name), "utf8")));
      if (r.success && r.data && f.name === `${idOf(r.data)}.json`) out.push(r.data);
    } catch {
      /* skip unreadable file */
    }
  }
  return out.sort((a, b) => idOf(a).localeCompare(idOf(b)));
}

let sims: Simulation[] | null = null;
let projs: Project[] | null = null;
let assess: AssessmentDef[] | null = null;

export const loadSimulations = (): Simulation[] => (sims ??= loadDir(root(), (x) => simulationSchema.safeParse(x), (s) => s.id));
export const loadProjects = (): Project[] => (projs ??= loadDir(join(root(), "projects"), (x) => projectSchema.safeParse(x), (p) => p.id));
export const loadAssessments = (): AssessmentDef[] => (assess ??= loadDir(join(root(), "assessments"), (x) => {
  const r = assessmentSchema.safeParse(x);
  return r.success ? { success: true, data: asAssessmentDef(r.data) } : { success: false };
}, (a) => a.id));

export const getSimulation = (id: string) => loadSimulations().find((s) => s.id === id);
export const getProject = (id: string) => loadProjects().find((p) => p.id === id);
export const getAssessment = (id: string) => loadAssessments().find((a) => a.id === id);

export function taskFor(kind: "project" | "simulation", id: string): LoadedTask | null {
  if (kind === "simulation") {
    const s = getSimulation(id);
    return s ? { kind, id: s.id, version: s.version, title: s.title, skills: s.skills, rubric: s.rubric } : null;
  }
  const p = getProject(id);
  return p ? { kind, id: p.id, version: p.version, title: p.title, skills: p.skills, rubric: p.rubric } : null;
}

/** All distinct skill ids referenced by authored mastery content, for reconciliation against the career framework. */
export function referencedSkills(): string[] {
  return [...new Set([...loadSimulations().flatMap((s) => s.skills), ...loadProjects().flatMap((p) => p.skills), ...loadAssessments().flatMap((a) => a.skills)])].sort();
}

/** What a learner may see of a rubric: which things are checked and judged, never the expected values or paths. */
export function publicRubric(r: Simulation["rubric"]) {
  return {
    required: r.checks.filter((c) => c.required).map((c) => c.label),
    optional: r.checks.filter((c) => !c.required).map((c) => c.label),
    judged: r.judged.map((j) => ({ id: j.id, label: j.label, descriptor: j.descriptor, minScore: j.minScore })),
  };
}

/** A simulation as a browser may see it: scenario, inputs and fields, with the rubric reduced to its public form. No answer keys. */
export function publicSimulation(s: Simulation) {
  const { rubric, ...rest } = s;
  return { ...rest, rubric: publicRubric(rubric) };
}

export function publicProject(p: Project) {
  const { rubric, ...rest } = p;
  return { ...rest, rubric: publicRubric(rubric) };
}
export type PublicSimulation = ReturnType<typeof publicSimulation>;
export type PublicProject = ReturnType<typeof publicProject>;
