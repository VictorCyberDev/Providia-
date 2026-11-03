import type { ResolvedRequirement } from "../requirements/types";

/**
 * Learning that solves an application problem, shown at the moment it helps, never as a catalogue. Only real courses in
 * content/courses are referenced (tests check each slug exists).
 */
export interface LearningSuggestion {
  courseSlug: string;
  title: string;
  why: string;
  route: string;
  forRequirement: string;
}

const BY_TYPE: Partial<Record<ResolvedRequirement["requirement"]["type"], { slug: string; title: string; why: string }>> = {
  personal_statement: { slug: "personal-statements", title: "Personal Statements", why: "Before writing this statement, a short course on what reviewers look for." },
  cv: { slug: "cv-and-resume-mastery", title: "CV and Resume Mastery", why: "Your CV is asked for here. This course shows how to present your experience." },
};

export function learningFor(resolved: ResolvedRequirement[], mentionsInterview = false): LearningSuggestion[] {
  const out: LearningSuggestion[] = [];
  for (const r of resolved) {
    const m = BY_TYPE[r.requirement.type];
    if (!m || r.status === "satisfied" || r.status === "not_applicable") continue;
    out.push({ courseSlug: m.slug, title: m.title, why: m.why, route: `/learn/${m.slug}`, forRequirement: r.requirement.id });
  }
  if (mentionsInterview) out.push({ courseSlug: "scholarship-interview-preparation", title: "Scholarship Interview Preparation", why: "The official process includes an interview. Practise before it.", route: "/learn/scholarship-interview-preparation", forRequirement: "interview" });
  return out.slice(0, 2);
}

/** Career is revealed after activation (a save or a started application), not shown to brand-new users. */
export function shouldRevealCareer(o: { saved: number; applications: number; hasCareerGoal?: boolean }): boolean {
  return Boolean(o.hasCareerGoal) || o.applications > 0 || o.saved > 0;
}
