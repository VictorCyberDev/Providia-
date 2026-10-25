import type { CareerFramework, Competency, Importance, Level, Role, RoleRequirement, Skill } from "@/domain/career/types";
import { LEVELS, levelRank } from "@/domain/career/types";
import { ALLOWED_AUTHORITY, KIND_LEVEL, levelLabel } from "@/domain/career/evidence";
import type { EntityIndex } from "@/lib/discovery/entities";

/**
 * Pure data assembly for the public career and learning authority graph pages (M25).
 * No framework, fs or network imports: the server loader (load.ts) feeds real catalogues in, tests feed fixtures in.
 *
 * Honesty rules baked in here:
 *  - A course counts as "teaching" a skill only when it is an AUTHORED course (a file in content/courses). Courses that
 *    exist only in the curriculum plan are kept apart as `planned` and are always labelled as not yet published.
 *  - "Reaches the target" is a comparison of the course's declared level ceiling with the role's target. It says what the
 *    content can establish, never what a learner has achieved.
 *  - Unknown stays unknown: a missing hour estimate is `null`, never zero.
 */

export type School = "ai" | "sw" | "lead" | "career";
export const SCHOOL_NAMES: Record<School, string> = {
  ai: "AI and emerging technology",
  sw: "Software and engineering",
  lead: "Leadership and business",
  career: "Careers, study and funding",
};
export const schoolName = (s: string) => SCHOOL_NAMES[s as School] ?? s;

// ---------------------------------------------------------------------------------------------------- inputs

export interface CourseFact {
  slug: string; title: string; summary: string; school: string; cluster: string; level: string;
  estimatedHours: number; lessonCount: number;
  skills: Array<{ skill: string; upTo: Level }>;
  roles: string[]; prerequisites: string[]; lastReviewed: string;
}
/** A course in the curriculum plan (published or not). Only used to say what is planned and to label unpublished steps. */
export interface PlanFact {
  slug: string; title: string; school: string; cluster: string; level: string | null; estimatedHours: number | null;
  skills: Array<{ skill: string; upTo: Level }>; roles: string[]; prerequisites: string[];
}
export interface PathFact {
  id: string; title: string; summary: string; school: string; roles: string[];
  steps: Array<{ course: string; optional?: boolean; milestone?: string }>;
  skillsGained: string[]; proofGenerated: string[];
}
export interface TaskFact { kind: "simulation" | "project" | "assessment"; id: string; title: string; summary: string | null; skills: string[]; effort: string | null }

export interface GraphInput {
  frameworks: CareerFramework[];
  courses: CourseFact[];
  plan: PlanFact[];
  paths: PathFact[];
  tasks: TaskFact[];
}

// ------------------------------------------------------------------------------------- thin-page thresholds

/**
 * A page is only worth indexing when it carries enough real relationships to be useful on its own.
 * Zero relationships: the page does not exist (notFound). Fewer than the minimum: it renders for people but is `noindex`.
 */
export const THIN_PAGE_MIN = { career: 3, skill: 3, competency: 2, path: 3 } as const;
export type PageVerdict = "ok" | "noindex" | "missing";
export const verdictFor = (type: keyof typeof THIN_PAGE_MIN, relationships: number): PageVerdict =>
  relationships <= 0 ? "missing" : relationships < THIN_PAGE_MIN[type] ? "noindex" : "ok";

// ------------------------------------------------------------------------------------------ evidence levels

export interface EvidenceLevelInfo { level: Level; label: string; meaning: string; established: string[]; vouchedBy: string[] }
const MEANING: Record<Level, string> = {
  unknown: "Providia holds no valid evidence for this skill. Unknown is not the same as lacking the skill.",
  exposed: "The learner says they know it. Nothing has been checked, so it never counts toward meeting a role requirement.",
  learning: "The learner finished lessons that teach the skill. It shows exposure, not ability.",
  practised: "The learner completed checked practice exercises for the skill.",
  assessed: "The learner passed a server-scored assessment that covers the skill.",
  demonstrated: "A project or work simulation was accepted against a published rubric, by independent checks or a human reviewer.",
  validated: "An external credential holder or a human reviewer validated the skill. This is a separate step Providia does not grant on its own.",
};
const KIND_WORDS: Record<string, string> = {
  self_declared: "the learner's own claim",
  lesson_completed: "completed lessons",
  exercise_completed: "completed practice",
  assessment_passed: "a passed assessment",
  project_accepted: "an accepted project",
  simulation_passed: "a passed simulation",
  external_validated: "an external validation",
};
const AUTHORITY_WORDS: Record<string, string> = { learner: "the learner", system: "Providia's servers", rubric: "rubric checks", reviewer: "a human reviewer", external: "an external body" };

/** Derived from the evidence rules in src/domain/career/evidence.ts, so this explanation cannot drift from them. */
export function evidenceLevelInfo(): EvidenceLevelInfo[] {
  return LEVELS.map((level) => {
    const kinds = (Object.keys(KIND_LEVEL) as Array<keyof typeof KIND_LEVEL>).filter((k) => KIND_LEVEL[k] === level);
    return {
      level,
      label: levelLabel(level),
      meaning: MEANING[level],
      established: kinds.map((k) => KIND_WORDS[k] ?? k),
      vouchedBy: [...new Set(kinds.flatMap((k) => ALLOWED_AUTHORITY[k]))].map((a) => AUTHORITY_WORDS[a] ?? a),
    };
  });
}
export const levelMeaning = (level: Level) => MEANING[level];

// ---------------------------------------------------------------------------------------------------- the graph

export interface Importance3 { core: number; important: number; supporting: number }
export interface RoleRef extends RoleRequirement { roleId: string }
export interface SkillRecord extends Skill { school: string }
export interface CompetencyRecord extends Competency { school: string }
export interface RoleRecord extends Role { school: string }

export interface Graph {
  input: GraphInput;
  reviewedOn: (school: string) => string | null;
  basis: (school: string) => string | null;
  roles: Map<string, RoleRecord>;
  skills: Map<string, SkillRecord>;
  competencies: Map<string, CompetencyRecord>;
  skillsByCompetency: Map<string, string[]>;
  dependents: Map<string, string[]>;
  rolesBySkill: Map<string, RoleRef[]>;
  coursesBySkill: Map<string, Array<{ course: CourseFact; upTo: Level }>>;
  plannedBySkill: Map<string, PlanFact[]>;
  tasksBySkill: Map<string, TaskFact[]>;
  pathsBySkill: Map<string, PathFact[]>;
  pathsByRole: Map<string, PathFact[]>;
  authored: Map<string, CourseFact>;
  plan: Map<string, PlanFact>;
  paths: Map<string, PathFact>;
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

export function buildGraph(input: GraphInput): Graph {
  const roles = new Map<string, RoleRecord>();
  const skills = new Map<string, SkillRecord>();
  const competencies = new Map<string, CompetencyRecord>();
  const info = new Map<string, CareerFramework["info"]>();
  for (const f of input.frameworks) {
    info.set(f.info.vertical, f.info);
    for (const c of f.competencies) if (!competencies.has(c.id)) competencies.set(c.id, { ...c, school: f.info.vertical });
    for (const s of f.skills) if (!skills.has(s.id)) skills.set(s.id, { ...s, school: f.info.vertical });
    for (const r of f.roles) if (!roles.has(r.id)) roles.set(r.id, { ...r, school: f.info.vertical });
  }
  const skillsByCompetency = new Map<string, string[]>();
  const dependents = new Map<string, string[]>();
  for (const s of [...skills.values()].sort(byName)) {
    push(skillsByCompetency, s.competency, s.id);
    for (const p of s.prerequisites) push(dependents, p, s.id);
  }
  const rolesBySkill = new Map<string, RoleRef[]>();
  for (const r of [...roles.values()].sort(byName)) for (const q of r.requirements) push(rolesBySkill, q.skill, { ...q, roleId: r.id });

  const authored = new Map(input.courses.map((c) => [c.slug, c]));
  const plan = new Map(input.plan.map((p) => [p.slug, p]));
  const coursesBySkill = new Map<string, Array<{ course: CourseFact; upTo: Level }>>();
  for (const c of [...input.courses].sort((a, b) => a.slug.localeCompare(b.slug))) for (const s of c.skills) push(coursesBySkill, s.skill, { course: c, upTo: s.upTo });
  const plannedBySkill = new Map<string, PlanFact[]>();
  for (const p of [...input.plan].sort((a, b) => a.slug.localeCompare(b.slug))) if (!authored.has(p.slug)) for (const s of p.skills) push(plannedBySkill, s.skill, p);
  const tasksBySkill = new Map<string, TaskFact[]>();
  for (const t of [...input.tasks].sort((a, b) => a.id.localeCompare(b.id))) for (const s of new Set(t.skills)) push(tasksBySkill, s, t);
  const pathsBySkill = new Map<string, PathFact[]>();
  const pathsByRole = new Map<string, PathFact[]>();
  const paths = new Map<string, PathFact>();
  for (const p of [...input.paths].sort((a, b) => a.id.localeCompare(b.id))) {
    paths.set(p.id, p);
    for (const s of new Set(p.skillsGained)) push(pathsBySkill, s, p);
    for (const r of new Set(p.roles)) push(pathsByRole, r, p);
  }
  return {
    input,
    reviewedOn: (school) => info.get(school)?.reviewedOn ?? null,
    basis: (school) => info.get(school)?.basis ?? null,
    roles, skills, competencies, skillsByCompetency, dependents, rolesBySkill, coursesBySkill, plannedBySkill, tasksBySkill, pathsBySkill, pathsByRole, authored, plan, paths,
  };
}

// ------------------------------------------------------------------------------------------------------- views

/** The highest level Providia's published content can currently establish for a skill, or null when none can. */
export function highestEstablishable(courses: Array<{ upTo: Level }>, tasks: TaskFact[]): Level | null {
  let best: Level | null = null;
  const bump = (l: Level) => { if (best === null || levelRank(l) > levelRank(best)) best = l; };
  for (const c of courses) bump(c.upTo);
  for (const t of tasks) bump(t.kind === "assessment" ? "assessed" : "demonstrated");
  return best;
}

export interface RequirementRow {
  requirement: RoleRequirement;
  skill: SkillRecord;
  competency: CompetencyRecord | null;
  courses: Array<{ course: CourseFact; upTo: Level; reachesTarget: boolean }>;
  planned: PlanFact[];
  tasks: TaskFact[];
}
export interface RoleView {
  role: RoleRecord;
  rows: RequirementRow[];
  counts: Importance3;
  competencies: CompetencyRecord[];
  paths: PathFact[];
  tasks: TaskFact[];
  plannedOnly: PlanFact[];
  publishedCourses: CourseFact[];
  relationships: number;
  verdict: PageVerdict;
}

const importanceOrder: Record<Importance, number> = { core: 0, important: 1, supporting: 2 };

export function roleView(g: Graph, id: string): RoleView | null {
  const role = g.roles.get(id);
  if (!role) return null;
  const rows: RequirementRow[] = [...role.requirements]
    .sort((a, b) => importanceOrder[a.importance] - importanceOrder[b.importance] || (g.skills.get(a.skill)?.name ?? a.skill).localeCompare(g.skills.get(b.skill)?.name ?? b.skill))
    .flatMap((q) => {
      const skill = g.skills.get(q.skill);
      if (!skill) return [];
      return [{
        requirement: q,
        skill,
        competency: g.competencies.get(skill.competency) ?? null,
        courses: (g.coursesBySkill.get(q.skill) ?? []).map((c) => ({ ...c, reachesTarget: levelRank(c.upTo) >= levelRank(q.target) })),
        planned: g.plannedBySkill.get(q.skill) ?? [],
        tasks: g.tasksBySkill.get(q.skill) ?? [],
      }];
    });
  const counts: Importance3 = { core: 0, important: 0, supporting: 0 };
  for (const r of rows) counts[r.requirement.importance]++;
  const competencies = [...new Map(rows.flatMap((r) => (r.competency ? [[r.competency.id, r.competency] as const] : []))).values()];
  const tasks = [...new Map(rows.flatMap((r) => r.tasks).map((t) => [`${t.kind}:${t.id}`, t])).values()];
  const published = [...new Map(rows.flatMap((r) => r.courses).map((c) => [c.course.slug, c.course])).values()];
  const plannedOnly = [...new Map(rows.flatMap((r) => r.planned).map((p) => [p.slug, p])).values()].sort((a, b) => a.title.localeCompare(b.title));
  const paths = g.pathsByRole.get(id) ?? [];
  const relationships = rows.length + published.length + paths.length + tasks.length;
  return { role, rows, counts, competencies, paths, tasks, plannedOnly, publishedCourses: published, relationships, verdict: verdictFor("career", rows.length) };
}

export interface SkillView {
  skill: SkillRecord;
  competency: CompetencyRecord | null;
  prerequisites: SkillRecord[];
  dependents: SkillRecord[];
  related: SkillRecord[];
  courses: Array<{ course: CourseFact; upTo: Level }>;
  planned: PlanFact[];
  roles: Array<RoleRef & { roleName: string }>;
  tasks: TaskFact[];
  paths: PathFact[];
  establishable: Level | null;
  relationships: number;
  verdict: PageVerdict;
}

export function skillView(g: Graph, id: string): SkillView | null {
  const skill = g.skills.get(id);
  if (!skill) return null;
  const pick = (ids: string[]) => ids.flatMap((i) => (g.skills.has(i) ? [g.skills.get(i)!] : [])).sort(byName);
  const courses = g.coursesBySkill.get(id) ?? [];
  const tasks = g.tasksBySkill.get(id) ?? [];
  const roles = (g.rolesBySkill.get(id) ?? []).flatMap((r) => (g.roles.has(r.roleId) ? [{ ...r, roleName: g.roles.get(r.roleId)!.name }] : []))
    .sort((a, b) => importanceOrder[a.importance] - importanceOrder[b.importance] || a.roleName.localeCompare(b.roleName));
  const paths = g.pathsBySkill.get(id) ?? [];
  const prerequisites = pick(skill.prerequisites);
  const dependents = pick(g.dependents.get(id) ?? []);
  const related = pick(skill.related);
  const relationships = prerequisites.length + dependents.length + related.length + courses.length + tasks.length + roles.length + paths.length;
  return {
    skill, competency: g.competencies.get(skill.competency) ?? null, prerequisites, dependents, related, courses,
    planned: g.plannedBySkill.get(id) ?? [], roles, tasks, paths, establishable: highestEstablishable(courses, tasks), relationships, verdict: verdictFor("skill", relationships),
  };
}

export interface CompetencyView {
  competency: CompetencyRecord;
  skills: SkillRecord[];
  roles: Array<{ role: RoleRecord; skillCount: number; strongest: Importance }>;
  courses: CourseFact[];
  relationships: number;
  verdict: PageVerdict;
}
export function competencyView(g: Graph, id: string): CompetencyView | null {
  const competency = g.competencies.get(id);
  if (!competency) return null;
  const ids = g.skillsByCompetency.get(id) ?? [];
  const skills = ids.map((i) => g.skills.get(i)!).sort(byName);
  const idSet = new Set(ids);
  const roles = [...g.roles.values()].flatMap((role) => {
    const hit = role.requirements.filter((q) => idSet.has(q.skill));
    if (!hit.length) return [];
    const strongest = hit.map((q) => q.importance).sort((a, b) => importanceOrder[a] - importanceOrder[b])[0];
    return [{ role, skillCount: hit.length, strongest }];
  }).sort((a, b) => importanceOrder[a.strongest] - importanceOrder[b.strongest] || a.role.name.localeCompare(b.role.name));
  const courses = [...new Map(ids.flatMap((i) => g.coursesBySkill.get(i) ?? []).map((c) => [c.course.slug, c.course])).values()];
  const relationships = skills.length;
  return { competency, skills, roles, courses, relationships, verdict: verdictFor("competency", skills.length) };
}

export type StepStatus = "published" | "planned" | "unlisted";
export interface PathStepView {
  position: number;
  slug: string;
  optional: boolean;
  milestone: string | null;
  status: StepStatus;
  title: string;
  summary: string | null;
  level: string | null;
  hours: number | null;
  hoursBasis: "course" | "plan" | null;
  skills: Array<{ skill: SkillRecord; upTo: Level }>;
  lastReviewed: string | null;
}
export interface PathView {
  path: PathFact;
  steps: PathStepView[];
  skillsGained: SkillRecord[];
  roles: RoleRecord[];
  hours: { core: number; withOptional: number; unknownSteps: number; plannedSteps: number };
  published: number;
  /** Courses the steps assume that are not themselves earlier steps of this path (from the curriculum plan). */
  outsidePrerequisites: Array<{ slug: string; title: string; published: boolean }>;
  relationships: number;
  verdict: PageVerdict;
}
export function pathView(g: Graph, id: string): PathView | null {
  const path = g.paths.get(id);
  if (!path) return null;
  const steps: PathStepView[] = path.steps.map((s, i) => {
    const c = g.authored.get(s.course);
    const p = g.plan.get(s.course);
    const skillsOf = (c?.skills ?? p?.skills ?? []).flatMap((x) => (g.skills.has(x.skill) ? [{ skill: g.skills.get(x.skill)!, upTo: x.upTo }] : []));
    return {
      position: i + 1, slug: s.course, optional: Boolean(s.optional), milestone: s.milestone ?? null,
      status: c ? "published" : p ? "planned" : "unlisted",
      title: c?.title ?? p?.title ?? s.course.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase()),
      summary: c?.summary ?? null, level: c?.level ?? p?.level ?? null,
      hours: c ? c.estimatedHours : p?.estimatedHours ?? null, hoursBasis: c ? "course" : p?.estimatedHours != null ? "plan" : null,
      skills: skillsOf, lastReviewed: c?.lastReviewed ?? null,
    };
  });
  const sum = (xs: PathStepView[]) => xs.reduce((n, s) => n + (s.hours ?? 0), 0);
  const core = steps.filter((s) => !s.optional);
  const inPath = new Set<string>();
  const outside = new Map<string, { slug: string; title: string; published: boolean }>();
  for (const s of path.steps) {
    const prereqs = g.authored.get(s.course)?.prerequisites ?? g.plan.get(s.course)?.prerequisites ?? [];
    for (const q of prereqs) if (!inPath.has(q) && !path.steps.some((x) => x.course === q)) outside.set(q, { slug: q, title: g.authored.get(q)?.title ?? g.plan.get(q)?.title ?? q.replace(/-/g, " "), published: g.authored.has(q) });
    inPath.add(s.course);
  }
  const skillsGained = [...new Set(path.skillsGained)].flatMap((x) => (g.skills.has(x) ? [g.skills.get(x)!] : [])).sort(byName);
  const roles = path.roles.flatMap((r) => (g.roles.has(r) ? [g.roles.get(r)!] : [])).sort(byName);
  return {
    path, steps, skillsGained, roles,
    hours: { core: sum(core), withOptional: sum(steps), unknownSteps: steps.filter((s) => s.hours === null).length, plannedSteps: steps.filter((s) => s.status !== "published").length },
    published: steps.filter((s) => s.status === "published").length,
    outsidePrerequisites: [...outside.values()].sort((a, b) => a.title.localeCompare(b.title)),
    relationships: steps.length, verdict: verdictFor("path", steps.length),
  };
}

// --------------------------------------------------------------------------------------- related opportunities

/** Opportunity `fields` values that are honestly adjacent to a school. A school with no adjacent field gets no list. */
export const OPPORTUNITY_FIELDS_BY_SCHOOL: Record<School, string[]> = { ai: ["computing"], sw: ["computing", "engineering"], lead: ["business"], career: [] };

export interface RelatedOpportunity { title: string; href: string; deadline: string | null; organiser: string | null }

/** Open listings in the same broad field, soonest deadline first. A pointer for browsing only: it says nothing about eligibility or fit. */
export function relatedOpportunities(index: EntityIndex, school: string, limit = 4): RelatedOpportunity[] {
  const fields = OPPORTUNITY_FIELDS_BY_SCHOOL[school as School] ?? [];
  if (!fields.length) return [];
  const seen = new Set<string>();
  const out: RelatedOpportunity[] = [];
  const open = index.byType("opportunity")
    .filter((e) => e.attributes.status === "open" && Array.isArray(e.attributes.fields) && (e.attributes.fields as string[]).some((f) => fields.includes(f)))
    .filter((e) => e.relationships.some((r) => r.rel === "programme" && index.byId.has(r.target.id)))
    .sort((a, b) => String(a.attributes.deadline).localeCompare(String(b.attributes.deadline)) || a.id.localeCompare(b.id));
  for (const e of open) {
    const target = e.relationships.find((r) => r.rel === "programme")!.target;
    if (seen.has(target.id)) continue;
    seen.add(target.id);
    out.push({ title: target.title, href: index.byId.get(target.id)!.canonicalPath, deadline: typeof e.attributes.deadline === "string" ? e.attributes.deadline : null, organiser: typeof e.attributes.organiser === "string" ? e.attributes.organiser : null });
    if (out.length >= limit) break;
  }
  return out;
}

// ------------------------------------------------------------------------------------------ metadata + schema

export interface PageMeta { title: string; description: string }
/** Trim at a word boundary; never cut mid-sentence-fragment into an ellipsis the data did not contain. */
export function clip(text: string, max = 158): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[\s,;:.-]+$/, "")}…`;
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lead text clipped to leave room for the facts: the counts and the basis statement are never the part that gets cut. */
const compose = (lead: string, tail: string, max = 158) => (lead.length + 1 + tail.length <= max ? `${lead} ${tail}` : `${clip(lead, Math.max(40, max - tail.length - 1))} ${tail}`);

export function roleMeta(v: RoleView): PageMeta {
  const published = v.publishedCourses.length;
  const tail = `${plural(v.rows.length, "skill")} (${v.counts.core} core), ${published ? plural(published, "published course") : "no published course yet"}. Not hiring or salary data.`;
  return { title: `${v.role.name}: skills, courses and evidence`, description: compose(v.role.summary, tail) };
}
export function skillMeta(v: SkillView): PageMeta {
  const tail = `Needed by ${plural(v.roles.length, "role")}; ${plural(v.courses.length, "published course")}.`;
  return { title: `${v.skill.name} (${v.skill.id})`, description: compose(v.skill.summary, tail) };
}
export function competencyMeta(v: CompetencyView): PageMeta {
  return { title: `${v.competency.name}: skills in this competency`, description: compose(v.competency.summary, `${plural(v.skills.length, "skill")}, ${plural(v.roles.length, "role")} use them.`) };
}
export function pathMeta(v: PathView): PageMeta {
  const hrs = v.hours.core > 0 ? `, ${v.hours.unknownSteps || v.hours.plannedSteps ? "about " : ""}${v.hours.core} hours core` : "";
  return { title: `${v.path.title}: learning path`, description: compose(v.path.summary, `${plural(v.steps.length, "step")}, ${plural(v.skillsGained.length, "skill")} built${hrs}.`) };
}

export interface Crumb { name: string; path: string }
export function breadcrumbJsonLd(crumbs: Crumb[], siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${siteUrl}${c.path}` })),
  };
}

/** Pagination over an already-sorted list. Page numbers outside the range clamp, they never produce an empty page. */
export function paginate<T>(items: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const from = (p - 1) * size;
  return { items: items.slice(from, from + size), page: p, pages, total: items.length, from: items.length ? from + 1 : 0, to: Math.min(items.length, from + size) };
}
export const parsePage = (raw: string | string[] | undefined) => {
  const n = Number.parseInt(Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? ""), 10);
  return Number.isFinite(n) && n >= 1 && n <= 10_000 ? n : 1;
};
