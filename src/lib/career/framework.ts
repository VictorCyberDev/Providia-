import { collectRegistry, type Registry } from "@/domain/career/registry";
import type { CareerFramework, Role } from "@/domain/career/types";

/**
 * Framework lookups for the Career Intelligence application. Pure (no I/O). The registry is built once per server process.
 * Skill and role ids come only from the authored frameworks in src/domain/career/verticals.
 */
export const SCHOOL_NAMES: Record<string, string> = {
  ai: "AI & Emerging Technology",
  sw: "Software, Product and Design",
  lead: "Leadership and Entrepreneurship",
  career: "Career and Opportunity Mastery",
};

/** The vertical the product treats as its reference: it must work end to end first. */
export const REFERENCE_VERTICAL = "ai";

let registry: Registry | null = null;
export const careerRegistry = (): Registry => (registry ??= collectRegistry());

export interface RoleRef {
  role: Role;
  framework: CareerFramework;
  vertical: string;
}

export function findRole(roleId: string, reg: Registry = careerRegistry()): RoleRef | null {
  const role = reg.roles.get(roleId);
  if (!role) return null;
  const framework = reg.frameworks.find((f) => f.info.vertical === role.vertical);
  return framework ? { role, framework, vertical: role.vertical } : null;
}

export interface RoleCard {
  id: string;
  name: string;
  family: string;
  summary: string;
  requirementCount: number;
  coreCount: number;
}
export interface RoleGroup {
  vertical: string;
  schoolName: string;
  frameworkVersion: string;
  /** How the framework was made, stated openly (authored, not labour-market data). */
  basis: string;
  reviewedOn: string;
  roles: RoleCard[];
}

/** Roles grouped by school/vertical with the honest framework description. The reference vertical comes first. */
export function roleGroups(reg: Registry = careerRegistry()): RoleGroup[] {
  const groups = reg.frameworks
    .filter((f) => f.roles.length > 0)
    .map<RoleGroup>((f) => ({
      vertical: f.info.vertical,
      schoolName: SCHOOL_NAMES[f.info.vertical] ?? f.info.vertical,
      frameworkVersion: f.info.version,
      basis: f.info.basis,
      reviewedOn: f.info.reviewedOn,
      roles: f.roles.map((r) => ({ id: r.id, name: r.name, family: r.family, summary: r.summary, requirementCount: r.requirements.length, coreCount: r.requirements.filter((q) => q.importance === "core").length })),
    }));
  return groups.sort((a, b) => Number(b.vertical === REFERENCE_VERTICAL) - Number(a.vertical === REFERENCE_VERTICAL));
}

export const isRoleId = (id: string, reg: Registry = careerRegistry()): boolean => reg.roleIds.has(id);
export const isSkillId = (id: string, reg: Registry = careerRegistry()): boolean => reg.skillIds.has(id);
