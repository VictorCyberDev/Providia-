import { loadCourses, loadPaths } from "@/lib/learn/catalog";
import { loadAssessments, loadProjects, loadSimulations } from "@/lib/mastery/content";
import type { LearningPath } from "@/domain/learn/path";
import { buildCourseOffers, buildProofTasks, type CareerCourse, type ProofTask } from "./offers";

/**
 * Server-only loaders for authored content (courses, paths, Mastery tasks). They reuse Learn's and Mastery's own loaders, which skip any file
 * that fails its schema, so a broken file can never be recommended. Needs the same content/** tracing as those routes (docs/integration/career.md).
 * Never import this from a client component.
 */
export interface CareerContent {
  offers: CareerCourse[];
  proof: ProofTask[];
  paths: LearningPath[];
}

let cache: CareerContent | null = null;

export function loadCareerContent(): CareerContent {
  if (cache) return cache;
  return (cache = {
    offers: buildCourseOffers(loadCourses()),
    proof: buildProofTasks({
      simulations: loadSimulations().map((s) => ({ id: s.id, title: s.title, summary: s.summary, skills: s.skills, estimatedMinutes: s.estimatedMinutes })),
      projects: loadProjects().map((p) => ({ id: p.id, title: p.title, summary: p.summary, skills: p.skills, estimatedHours: p.estimatedHours })),
      assessments: loadAssessments().map((a) => ({ id: a.id, title: a.title, skills: a.skills })),
    }),
    paths: loadPaths(),
  });
}
