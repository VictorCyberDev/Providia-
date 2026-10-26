import type { CareerFramework } from "./types";
import { LEVELS } from "./types";

/** Structural problems in a framework. An empty list means every reference resolves and the skill graph is acyclic. */
export function validateFramework(f: CareerFramework): string[] {
  const errors: string[] = [];
  const skills = new Map(f.skills.map((s) => [s.id, s]));
  const competencies = new Set(f.competencies.map((c) => c.id));
  const dup = (ids: string[], what: string) => ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => errors.push(`duplicate ${what} id: ${id}`));
  dup(f.skills.map((s) => s.id), "skill");
  dup(f.roles.map((r) => r.id), "role");
  dup(f.competencies.map((c) => c.id), "competency");

  for (const s of f.skills) {
    if (!competencies.has(s.competency)) errors.push(`skill ${s.id}: unknown competency ${s.competency}`);
    for (const p of s.prerequisites) if (!skills.has(p)) errors.push(`skill ${s.id}: unknown prerequisite ${p}`);
    for (const p of s.related) if (!skills.has(p)) errors.push(`skill ${s.id}: unknown related skill ${p}`);
    if (s.prerequisites.includes(s.id)) errors.push(`skill ${s.id}: is its own prerequisite`);
    if (s.summary.trim().length < 30) errors.push(`skill ${s.id}: summary too thin`);
  }
  // Cycle detection (depth-first).
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string, trail: string[]) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      errors.push(`prerequisite cycle: ${[...trail, id].join(" -> ")}`);
      return;
    }
    state.set(id, 1);
    for (const p of skills.get(id)?.prerequisites ?? []) if (skills.has(p)) visit(p, [...trail, id]);
    state.set(id, 2);
  };
  for (const s of f.skills) visit(s.id, []);

  for (const r of f.roles) {
    const seen = new Set<string>();
    if (!r.requirements.some((q) => q.importance === "core")) errors.push(`role ${r.id}: no core requirement`);
    for (const q of r.requirements) {
      if (!skills.has(q.skill)) errors.push(`role ${r.id}: unknown skill ${q.skill}`);
      if (seen.has(q.skill)) errors.push(`role ${r.id}: skill ${q.skill} listed twice`);
      seen.add(q.skill);
      if (!(LEVELS as readonly string[]).includes(q.target) || q.target === "unknown") errors.push(`role ${r.id}: bad target for ${q.skill}`);
      if (q.why.trim().length < 20) errors.push(`role ${r.id}: requirement ${q.skill} has no real explanation`);
    }
  }
  return errors;
}

/** All transitive prerequisites of a skill, deepest foundations first. */
export function prerequisiteChain(f: CareerFramework, skillId: string): string[] {
  const byId = new Map(f.skills.map((s) => [s.id, s]));
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    for (const p of byId.get(id)?.prerequisites ?? []) {
      if (seen.has(p)) continue;
      seen.add(p);
      walk(p);
      out.push(p);
    }
  };
  walk(skillId);
  return out;
}

/** Number of prerequisite layers beneath a skill (0 for a foundation). Used to teach foundations first. */
export function skillDepth(f: CareerFramework, skillId: string): number {
  const byId = new Map(f.skills.map((s) => [s.id, s]));
  const memo = new Map<string, number>();
  const depth = (id: string, guard = 0): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (guard > 50) return 0;
    const ps = byId.get(id)?.prerequisites ?? [];
    const d = ps.length ? 1 + Math.max(...ps.map((p) => depth(p, guard + 1))) : 0;
    memo.set(id, d);
    return d;
  };
  return depth(skillId);
}
