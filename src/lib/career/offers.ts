import type { Course } from "@/domain/learn/course";
import type { CourseOffer, Level } from "@/domain/career/types";
import { levelRank } from "@/domain/career/types";

/**
 * Pure builders that turn authored content into what the diagnosis needs. No file access here (see catalog-server.ts), so they are unit-tested
 * with fixtures.
 *
 * `published` means: the course file exists and passed the course schema (the loader drops invalid files). Nothing else is implied about quality.
 */
export interface CareerCourse extends CourseOffer {
  level: Course["level"];
  estimatedHours: number;
  summary: string;
}

export function buildCourseOffers(courses: Course[]): CareerCourse[] {
  return courses.map((c) => ({
    slug: c.slug,
    title: c.title,
    published: true,
    skills: c.skills.map((s) => ({ skill: s.skill, upTo: s.upTo as Level })),
    hasAssessment: c.assessment.items.length > 0,
    hasProject: Boolean(c.project),
    hasSimulation: Boolean(c.simulation),
    level: c.level,
    estimatedHours: c.estimatedHours,
    summary: c.summary,
  }));
}

export type ProofKind = "simulation" | "project" | "assessment";

/** A standalone Mastery task (content/simulations) that can produce evidence for skills. */
export interface ProofTask {
  kind: ProofKind;
  id: string;
  title: string;
  summary: string;
  skills: string[];
  /** The strongest level a successful result can establish. Passing or acceptance is never guaranteed. */
  upTo: Level;
  href: string;
  effort: string;
}

export interface ProofSources {
  simulations: Array<{ id: string; title: string; summary: string; skills: string[]; estimatedMinutes: number }>;
  projects: Array<{ id: string; title: string; summary: string; skills: string[]; estimatedHours: number }>;
  assessments: Array<{ id: string; title: string; skills: string[] }>;
}

export function buildProofTasks(src: ProofSources): ProofTask[] {
  const out: ProofTask[] = [
    ...src.simulations.map<ProofTask>((s) => ({ kind: "simulation", id: s.id, title: s.title, summary: s.summary, skills: s.skills, upTo: "demonstrated", href: `/app/proof/simulations/${s.id}`, effort: `about ${s.estimatedMinutes} minutes` })),
    ...src.projects.map<ProofTask>((p) => ({ kind: "project", id: p.id, title: p.title, summary: p.summary, skills: p.skills, upTo: "demonstrated", href: `/app/proof/projects/${p.id}`, effort: `about ${p.estimatedHours} hours` })),
    ...src.assessments.map<ProofTask>((a) => ({ kind: "assessment", id: a.id, title: a.title, summary: "A server-scored check of what you know.", skills: a.skills, upTo: "assessed", href: `/app/proof/assessments/${a.id}`, effort: "a scored check" })),
  ];
  return out.sort((a, b) => levelRank(b.upTo) - levelRank(a.upTo) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
}

export const proofTasksForSkill = (tasks: ProofTask[], skill: string): ProofTask[] => tasks.filter((t) => t.skills.includes(skill));

/** Offers that teach a skill, best coverage first. Unpublished offers are never recommended. */
export function coursesForSkill(offers: CareerCourse[], skill: string): CareerCourse[] {
  return offers
    .filter((c) => c.published && c.skills.some((s) => s.skill === skill))
    .sort((a, b) => levelRank(b.skills.find((s) => s.skill === skill)!.upTo) - levelRank(a.skills.find((s) => s.skill === skill)!.upTo) || a.slug.localeCompare(b.slug));
}
