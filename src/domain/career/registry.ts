import { framework as ai } from "./verticals/ai";
import { framework as career } from "./verticals/career";
import { framework as lead } from "./verticals/lead";
import { framework as sw } from "./verticals/sw";
import { validateFramework } from "./graph";
import type { CareerFramework, Role, Skill } from "./types";

/** Every vertical framework, in school order. Skill ids are namespaced by school ("ai.", "sw.", "lead.", "career."). */
export const FRAMEWORKS: CareerFramework[] = [ai, sw, lead, career];

export interface Registry {
  frameworks: CareerFramework[];
  skills: Map<string, Skill>;
  roles: Map<string, Role & { vertical: string }>;
  skillIds: Set<string>;
  roleIds: Set<string>;
}

export function collectRegistry(frameworks: CareerFramework[] = FRAMEWORKS): Registry {
  const skills = new Map<string, Skill>();
  const roles = new Map<string, Role & { vertical: string }>();
  for (const f of frameworks) {
    for (const s of f.skills) skills.set(s.id, s);
    for (const r of f.roles) roles.set(r.id, { ...r, vertical: f.info.vertical });
  }
  return { frameworks, skills, roles, skillIds: new Set(skills.keys()), roleIds: new Set(roles.keys()) };
}

/** Structural errors in every authored framework (empty frameworks are skipped). */
export const validateAll = (frameworks: CareerFramework[] = FRAMEWORKS) => frameworks.filter((f) => f.skills.length || f.roles.length).flatMap((f) => validateFramework(f).map((e) => `${f.info.vertical}: ${e}`));
