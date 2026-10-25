import type { CareerFramework, Importance } from "../career/types";

/**
 * Interview preparation model (M16). Question sets are authored content (content/interviews/<set>.json), validated here.
 * A role's interview plan is drawn from the role's own requirements in the career registry, so what you practise follows
 * what the role asks for. Practice produces coverage feedback only: it never produces skill evidence.
 */
export type InterviewFormat = "star" | "explain" | "scenario" | "motivation";
export type InterviewDifficulty = "foundation" | "intermediate" | "advanced";
export type InterviewSetKind = "role" | "behavioural" | "scholarship";

export const FORMATS: readonly InterviewFormat[] = ["star", "explain", "scenario", "motivation"];
export const DIFFICULTIES: readonly InterviewDifficulty[] = ["foundation", "intermediate", "advanced"];
const DIFFICULTY_RANK: Record<InterviewDifficulty, number> = { foundation: 0, intermediate: 1, advanced: 2 };

/** One content point a strong answer includes. Matched deterministically: `any` lists word stems or phrases, any one counts. */
export interface Marker {
  label: string;
  any: string[];
}

export interface RubricCriterion {
  id: string;
  label: string;
  /** 1 to 3. */
  weight: number;
  descriptors: { strong: string; adequate: string; weak: string };
  markers: Marker[];
}

export interface InterviewQuestion {
  id: string;
  prompt: string;
  /** Role sets: a career-registry competency id of the role's school. Behavioural and scholarship sets: an id from the set's own list. */
  competency: string;
  difficulty: InterviewDifficulty;
  format: InterviewFormat;
  /** Role sets: registry skill ids this question draws on (a subset of the role's requirements). */
  skills?: string[];
  strongAnswerDemonstrates: string[];
  redFlags: string[];
  rubric: RubricCriterion[];
  minWords?: number;
  maxWords?: number;
}

export interface InterviewSet {
  id: string;
  version: string;
  kind: InterviewSetKind;
  title: string;
  summary: string;
  roleId?: string;
  /** Behavioural and scholarship sets define their own competency areas; role sets use the registry's. */
  competencies?: Array<{ id: string; name: string }>;
  questions: InterviewQuestion[];
}

/** What a learner may see before answering: no rubric markers, no red flags. */
export interface PublicQuestion {
  id: string;
  setId: string;
  prompt: string;
  competency: string;
  competencyLabel: string;
  difficulty: InterviewDifficulty;
  format: InterviewFormat;
  minWords: number;
  maxWords: number;
}

export const DEFAULT_BOUNDS: Record<InterviewFormat, { min: number; max: number }> = {
  star: { min: 45, max: 450 },
  scenario: { min: 40, max: 450 },
  explain: { min: 35, max: 400 },
  motivation: { min: 35, max: 350 },
};
export const boundsOf = (q: Pick<InterviewQuestion, "format" | "minWords" | "maxWords">) => ({ min: q.minWords ?? DEFAULT_BOUNDS[q.format].min, max: q.maxWords ?? DEFAULT_BOUNDS[q.format].max });

/* ---------------- validation ---------------- */

const SEMVER = /^\d+\.\d+\.\d+$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Structural and referential problems in one authored set. Empty means the set is usable. */
export function validateInterviewSet(set: InterviewSet, frameworks: CareerFramework[]): string[] {
  const errors: string[] = [];
  const err = (m: string) => errors.push(`${set.id}: ${m}`);
  if (!SLUG.test(set.id)) err("id must be lowercase-hyphen");
  if (!SEMVER.test(set.version)) err("version must be semver");
  if (!["role", "behavioural", "scholarship"].includes(set.kind)) err("bad kind");
  if (set.title.trim().length < 5 || set.summary.trim().length < 30) err("title or summary too thin");

  const skills = new Map(frameworks.flatMap((f) => f.skills.map((s) => [s.id, s] as const)));
  const role = set.roleId ? frameworks.flatMap((f) => f.roles.map((r) => ({ r, f }))).find((x) => x.r.id === set.roleId) : undefined;
  let validCompetencies: Set<string>;
  if (set.kind === "role") {
    if (!role) err(`roleId ${String(set.roleId)} is not in the career registry`);
    validCompetencies = new Set((role?.f.competencies ?? []).map((c) => c.id));
  } else {
    if (set.roleId) err("only role sets have a roleId");
    if (!set.competencies?.length) err("needs its own competency list");
    validCompetencies = new Set((set.competencies ?? []).map((c) => c.id));
  }
  const roleSkills = new Set((role?.r.requirements ?? []).map((q) => q.skill));

  const seen = new Set<string>();
  for (const q of set.questions) {
    const at = (m: string) => err(`${q.id}: ${m}`);
    if (!SLUG.test(q.id)) at("id must be lowercase-hyphen");
    if (seen.has(q.id)) at("duplicate question id");
    seen.add(q.id);
    if (q.prompt.trim().length < 40) at("prompt too short to be a real question");
    if (!DIFFICULTIES.includes(q.difficulty)) at("bad difficulty");
    if (!FORMATS.includes(q.format)) at("bad format");
    if (!validCompetencies.has(q.competency)) at(`competency ${q.competency} is not defined for this set`);
    if (q.strongAnswerDemonstrates.length < 2 || q.strongAnswerDemonstrates.some((s) => s.trim().length < 20)) at("needs at least two real 'strong answer demonstrates' points");
    if (q.redFlags.length < 2 || q.redFlags.some((s) => s.trim().length < 15)) at("needs at least two real red flags");
    if (set.kind === "role") {
      if (!q.skills?.length) at("role questions must name the skills they draw on");
      else if (!q.skills.some((s) => skills.get(s)?.competency === q.competency)) at(`competency ${q.competency} is not the competency of any listed skill`);
      for (const s of q.skills ?? []) {
        if (!skills.has(s)) at(`unknown skill ${s}`);
        else if (role && !roleSkills.has(s)) at(`skill ${s} is not a requirement of ${set.roleId}`);
      }
    }
    if (q.rubric.length < 3 || q.rubric.length > 5) at("rubric needs 3 to 5 criteria");
    const crit = new Set<string>();
    for (const c of q.rubric) {
      if (crit.has(c.id)) at(`duplicate criterion ${c.id}`);
      crit.add(c.id);
      if (!SLUG.test(c.id)) at(`criterion id ${c.id} must be lowercase-hyphen`);
      if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 3) at(`criterion ${c.id}: weight must be 1 to 3`);
      if (c.label.trim().length < 5) at(`criterion ${c.id}: label too thin`);
      for (const k of ["strong", "adequate", "weak"] as const) if ((c.descriptors?.[k] ?? "").trim().length < 15) at(`criterion ${c.id}: ${k} descriptor too thin`);
      if (c.markers.length < 2) at(`criterion ${c.id}: needs at least two content markers`);
      for (const m of c.markers) {
        if (m.label.trim().length < 8 || !m.any.length || m.any.some((a) => a !== a.toLowerCase() || !a.trim())) at(`criterion ${c.id}: marker "${m.label}" needs a label and lower-case stems`);
        // Single-word stems match as prefixes, so very short ones would match unrelated words.
        if (m.any.some((a) => !a.includes(" ") && a.length < 4)) at(`criterion ${c.id}: marker "${m.label}" has a stem shorter than four characters: ${m.any.filter((a) => !a.includes(" ") && a.length < 4).join(", ")}`);
      }
    }
    const b = boundsOf(q);
    if (b.min < 15 || b.max > 800 || b.min >= b.max) at("word bounds are not sensible");
  }
  if (set.kind === "role" && set.questions.length < 4) err("a role set needs at least four questions");
  return errors;
}

/* ---------------- the plan ---------------- */

const WEIGHT: Record<Importance, number> = { core: 3, important: 2, supporting: 1 };

export interface CompetencyArea {
  competency: string;
  name: string;
  /** Sum of requirement weights (core 3, important 2, supporting 1) of the role's skills in this area. */
  weight: number;
  skills: string[];
}

/** The competency areas a role asks for, heaviest first, drawn from its requirements and the skills' competencies. */
export function competencyAreas(framework: CareerFramework, roleId: string): CompetencyArea[] {
  const role = framework.roles.find((r) => r.id === roleId);
  if (!role) return [];
  const skill = new Map(framework.skills.map((s) => [s.id, s]));
  const names = new Map(framework.competencies.map((c) => [c.id, c.name]));
  const areas = new Map<string, CompetencyArea>();
  for (const q of role.requirements) {
    const comp = skill.get(q.skill)?.competency;
    if (!comp) continue;
    const a = areas.get(comp) ?? { competency: comp, name: names.get(comp) ?? comp, weight: 0, skills: [] };
    a.weight += WEIGHT[q.importance];
    a.skills.push(q.skill);
    areas.set(comp, a);
  }
  return [...areas.values()].sort((a, b) => b.weight - a.weight || a.competency.localeCompare(b.competency));
}

export interface PlanItem {
  setId: string;
  questionId: string;
  competency: string;
  competencyLabel: string;
  /** Why this question is in the plan. */
  reason: string;
}

export interface InterviewPlan {
  roleId: string | null;
  roleName: string | null;
  areas: CompetencyArea[];
  items: PlanItem[];
}

export interface PlanOptions {
  /** Total questions. */
  count?: number;
  /** How many of them come from the behavioural set. */
  behavioural?: number;
  /** Changes which equally-good questions are chosen, so repeat practice varies. Deterministic for a given value. */
  rotation?: number;
}

const roleQuestionScore = (q: InterviewQuestion, role: CareerFramework["roles"][number]): number => {
  const w = new Map(role.requirements.map((r) => [r.skill, WEIGHT[r.importance]]));
  return (q.skills ?? []).reduce((n, s) => n + (w.get(s) ?? 0), 0);
};

/** Role-appropriate plan: questions for the role's heaviest competency areas first, easier before harder, plus behavioural questions. */
export function buildRolePlan(framework: CareerFramework, roleId: string, sets: InterviewSet[], opts: PlanOptions = {}): InterviewPlan {
  const role = framework.roles.find((r) => r.id === roleId);
  if (!role) return { roleId, roleName: null, areas: [], items: [] };
  const count = Math.max(1, Math.min(opts.count ?? 6, 12));
  const behaviouralN = Math.min(opts.behavioural ?? 2, Math.max(0, count - 1));
  const rotation = Math.max(0, Math.floor(opts.rotation ?? 0));
  const areas = competencyAreas(framework, roleId);
  const roleSet = sets.find((s) => s.kind === "role" && s.roleId === roleId);
  const items: PlanItem[] = [];
  const used = new Set<string>();

  const technicalN = count - behaviouralN;
  if (roleSet) {
    const byArea = new Map(areas.map((a) => [a.competency, roleSet.questions.filter((q) => q.competency === a.competency)]));
    let round = 0;
    while (items.length < technicalN && round < 6) {
      let progressed = false;
      for (const a of areas) {
        if (items.length >= technicalN) break;
        const pool = (byArea.get(a.competency) ?? []).filter((q) => !used.has(q.id)).sort((x, y) => roleQuestionScore(y, role) - roleQuestionScore(x, role) || DIFFICULTY_RANK[x.difficulty] - DIFFICULTY_RANK[y.difficulty] || x.id.localeCompare(y.id));
        if (!pool.length) continue;
        const best = roleQuestionScore(pool[0]!, role);
        const ties = pool.filter((q) => roleQuestionScore(q, role) === best);
        const pick = ties[rotation % ties.length]!;
        used.add(pick.id);
        const skillNames = (pick.skills ?? []).map((s) => framework.skills.find((x) => x.id === s)?.name ?? s).slice(0, 2).join(" and ");
        items.push({ setId: roleSet.id, questionId: pick.id, competency: a.competency, competencyLabel: a.name, reason: `${a.name} carries weight ${a.weight} for ${role.name}${skillNames ? `; this question draws on ${skillNames}` : ""}.` });
        progressed = true;
      }
      if (!progressed) break;
      round++;
    }
    // Easier before harder within the plan, stable otherwise.
    const qOf = (i: PlanItem) => roleSet.questions.find((q) => q.id === i.questionId)!;
    items.sort((a, b) => DIFFICULTY_RANK[qOf(a).difficulty] - DIFFICULTY_RANK[qOf(b).difficulty]);
  }

  const beh = sets.find((s) => s.kind === "behavioural");
  if (beh && behaviouralN > 0) {
    const comps = beh.competencies ?? [];
    const ordered = [...beh.questions].sort((a, b) => a.id.localeCompare(b.id));
    const picked: InterviewQuestion[] = [];
    const seenComp = new Set<string>();
    for (let i = 0; i < ordered.length && picked.length < behaviouralN; i++) {
      const q = ordered[(i + rotation) % ordered.length]!;
      if (seenComp.has(q.competency)) continue;
      seenComp.add(q.competency);
      picked.push(q);
    }
    for (const q of picked) items.push({ setId: beh.id, questionId: q.id, competency: q.competency, competencyLabel: comps.find((c) => c.id === q.competency)?.name ?? q.competency, reason: "Every interview includes behavioural questions about how you work with others and handle problems." });
  }
  return { roleId, roleName: role.name, areas, items };
}

/** Plan from one non-role set (behavioural or scholarship): one question per competency first, then easier before harder. */
export function buildSetPlan(set: InterviewSet, opts: PlanOptions = {}): InterviewPlan {
  const count = Math.max(1, Math.min(opts.count ?? 6, 12));
  const rotation = Math.max(0, Math.floor(opts.rotation ?? 0));
  const comps = set.competencies ?? [];
  const ordered = [...set.questions].sort((a, b) => a.id.localeCompare(b.id));
  const items: PlanItem[] = [];
  const used = new Set<string>();
  const label = (id: string) => comps.find((c) => c.id === id)?.name ?? id;
  for (let pass = 0; pass < 2 && items.length < count; pass++) {
    for (let i = 0; i < ordered.length && items.length < count; i++) {
      const q = ordered[(i + rotation) % ordered.length]!;
      if (used.has(q.id)) continue;
      if (pass === 0 && items.some((x) => x.competency === q.competency)) continue;
      used.add(q.id);
      items.push({ setId: set.id, questionId: q.id, competency: q.competency, competencyLabel: label(q.competency), reason: pass === 0 ? `Covers ${label(q.competency)}.` : `A second question on ${label(q.competency)}.` });
    }
  }
  const byId = new Map(set.questions.map((q) => [q.id, q]));
  items.sort((a, b) => DIFFICULTY_RANK[byId.get(a.questionId)!.difficulty] - DIFFICULTY_RANK[byId.get(b.questionId)!.difficulty]);
  return { roleId: null, roleName: null, areas: [], items };
}

export function toPublic(q: InterviewQuestion, set: InterviewSet, competencyLabel: string): PublicQuestion {
  const b = boundsOf(q);
  return { id: q.id, setId: set.id, prompt: q.prompt, competency: q.competency, competencyLabel, difficulty: q.difficulty, format: q.format, minWords: b.min, maxWords: b.max };
}
