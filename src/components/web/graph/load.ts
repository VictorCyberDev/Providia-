import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FRAMEWORKS } from "@/domain/career/registry";
import { LEVELS, type Level } from "@/domain/career/types";
import { loadCourses, loadMatrix, loadPaths } from "@/lib/learn/catalog";
import { loadAssessments, loadProjects, loadSimulations } from "@/lib/mastery/content";
import { canonicalPathFor, entityId, type DiscoveryEntity, type EntityIndex, type EntityType } from "@/lib/discovery/entities";
import { getEntityIndex } from "@/lib/discovery/source";
import { buildGraph, competencyView, pathView, roleView, skillView, type Graph, type GraphInput, type PlanFact, type TaskFact } from "./model";

/**
 * Server-only loader: the real catalogues in, one memoised Graph out. Never import from a client component
 * (it reads content/ from disk and the mastery loaders carry answer keys; only titles, summaries and skill ids leave this file).
 */
const isLevel = (x: unknown): x is Level => typeof x === "string" && (LEVELS as readonly string[]).includes(x);

function loadPlan(): PlanFact[] {
  const out: PlanFact[] = [];
  let matrix: ReturnType<typeof loadMatrix> = [];
  try { matrix = loadMatrix(); } catch { return out; }
  const plans: Record<string, Record<string, { level?: string; prerequisites?: string[]; skills?: Array<{ skill: string; upTo: string }>; roles?: string[]; estimatedHours?: number }>> = {};
  for (const school of ["ai", "sw", "lead", "career"]) {
    const file = join(process.cwd(), "content/courses/_matrix", `plan-${school}.json`);
    try { if (existsSync(file)) plans[school] = JSON.parse(readFileSync(file, "utf8")); } catch { /* unreadable plan: its courses simply have no plan details */ }
  }
  for (const m of matrix) {
    const p = plans[m.school]?.[m.slug];
    out.push({
      slug: m.slug, title: m.title, school: m.school, cluster: m.cluster, level: p?.level ?? null,
      estimatedHours: typeof p?.estimatedHours === "number" ? p.estimatedHours : null,
      skills: (p?.skills ?? []).filter((s) => isLevel(s.upTo)).map((s) => ({ skill: s.skill, upTo: s.upTo as Level })),
      roles: p?.roles ?? [], prerequisites: p?.prerequisites ?? [],
    });
  }
  return out;
}

function loadTasks(): TaskFact[] {
  const tasks: TaskFact[] = [];
  try {
    for (const s of loadSimulations()) tasks.push({ kind: "simulation", id: s.id, title: s.title, summary: s.summary, skills: s.skills, effort: `${s.estimatedMinutes} minutes` });
    for (const p of loadProjects()) tasks.push({ kind: "project", id: p.id, title: p.title, summary: p.summary, skills: p.skills, effort: `about ${p.estimatedHours} hours` });
    for (const a of loadAssessments()) tasks.push({ kind: "assessment", id: a.id, title: a.title, summary: null, skills: a.skills, effort: null });
  } catch { /* mastery content unreadable: no tasks are claimed */ }
  return tasks;
}

export function loadGraphInput(): GraphInput {
  let courses: GraphInput["courses"] = [];
  let paths: GraphInput["paths"] = [];
  try {
    courses = loadCourses().map((c) => ({
      slug: c.slug, title: c.title, summary: c.summary, school: c.school, cluster: c.cluster, level: c.level, estimatedHours: c.estimatedHours,
      lessonCount: c.modules.reduce((n, m) => n + m.lessons.length, 0), skills: c.skills, roles: c.roles, prerequisites: c.prerequisites, lastReviewed: c.lastReviewed,
    }));
    paths = loadPaths().map((p) => ({ id: p.id, title: p.title, summary: p.summary, school: p.school, roles: p.roles, steps: p.steps, skillsGained: p.skillsGained, proofGenerated: p.proofGenerated }));
  } catch { /* content/ unreadable: pages that need it show only what exists */ }
  return { frameworks: FRAMEWORKS, courses, plan: loadPlan(), paths, tasks: loadTasks() };
}

let cached: Graph | null = null;
export const getGraph = (): Graph => (cached ??= buildGraph(loadGraphInput()));

/** Entity from the discovery index, or null (the page then calls notFound(): page, sitemap and API agree). */
export function liveEntity(type: EntityType, key: string): { entity: DiscoveryEntity; index: EntityIndex } | null {
  const index = getEntityIndex();
  const entity = index.byId.get(entityId(type, key));
  return entity && entity.hasOwnPage ? { entity, index } : null;
}

/** Keys of live entities of a type, for generateStaticParams. Empty when the type is not live yet (pages then render on demand). */
export const liveKeys = (type: EntityType): string[] => getEntityIndex().byType(type).filter((e) => e.hasOwnPage).map((e) => e.key);

/**
 * href for a link to another entity, or null when no page will answer for it. Courses are linked whenever an authored course
 * exists, because /learn/<slug> is already live; every other type must be live in the discovery index. Plain text is
 * rendered when this returns null, so a link on a graph page never leads to a 404.
 */
export function hrefFor(index: EntityIndex, graph: Graph, type: EntityType, key: string): string | null {
  if (type === "course") return graph.authored.has(key) ? canonicalPathFor("course", key) : null;
  if (!index.byId.get(entityId(type, key))?.hasOwnPage) return null;
  // A page that would answer notFound() because it has no relationships at all is not linked either.
  const verdict = type === "skill" ? skillView(graph, key)?.verdict : type === "career" ? roleView(graph, key)?.verdict : type === "competency" ? competencyView(graph, key)?.verdict : type === "path" ? pathView(graph, key)?.verdict : "ok";
  return verdict && verdict !== "missing" ? canonicalPathFor(type, key) : null;
}
