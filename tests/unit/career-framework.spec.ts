import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { collectRegistry, FRAMEWORKS, validateAll } from "../../src/domain/career/registry";
import { levelRank } from "../../src/domain/career/types";
import { pathSchema } from "../../src/domain/learn/path";
import { readdirSync } from "node:fs";

const matrix: Array<{ slug: string; school: string }> = JSON.parse(readFileSync("content/courses/_matrix/matrix.json", "utf8"));
const reg = collectRegistry();

test("every authored framework is structurally sound (references resolve, no prerequisite cycles)", () => {
  expect(validateAll()).toEqual([]);
});

test("roles only require skills from their own school and never above 'demonstrated'", () => {
  const bad: string[] = [];
  for (const f of FRAMEWORKS) for (const r of f.roles) for (const q of r.requirements) {
    if (!q.skill.startsWith(`${f.info.vertical}.`)) bad.push(`${r.id} requires foreign skill ${q.skill}`);
    if (levelRank(q.target) > levelRank("demonstrated")) bad.push(`${r.id}/${q.skill} target above demonstrated`);
  }
  expect(bad).toEqual([]);
});

for (const f of FRAMEWORKS) {
  const planFile = `content/courses/_matrix/plan-${f.info.vertical}.json`;
  test(`curriculum plan for school "${f.info.vertical}" is complete, acyclic and covers every role requirement`, () => {
    test.skip(!f.skills.length, "framework not authored yet");
    expect(existsSync(planFile), `${planFile} exists`).toBe(true);
    const plan: Record<string, { level: string; prerequisites: string[]; skills: Array<{ skill: string; upTo: string }>; roles: string[]; nextCourses: string[]; estimatedHours: number; reviewVolatility: string }> = JSON.parse(readFileSync(planFile, "utf8"));
    const mine = matrix.filter((m) => m.school === f.info.vertical).map((m) => m.slug);
    const problems: string[] = [];
    for (const s of mine) if (!plan[s]) problems.push(`no plan entry for ${s}`);
    for (const s of Object.keys(plan)) if (!mine.includes(s)) problems.push(`plan entry ${s} is not a ${f.info.vertical} matrix course`);
    const taught = new Map<string, number>();
    for (const [slug, p] of Object.entries(plan)) {
      if (p.skills.length < 2) problems.push(`${slug}: fewer than 2 skills`);
      if (!p.roles.length) problems.push(`${slug}: no role`);
      for (const q of p.prerequisites) if (!matrix.some((m) => m.slug === q)) problems.push(`${slug}: unknown prerequisite ${q}`);
      for (const q of p.nextCourses) if (!matrix.some((m) => m.slug === q)) problems.push(`${slug}: unknown next course ${q}`);
      for (const r of p.roles) if (!f.roles.some((x) => x.id === r)) problems.push(`${slug}: unknown role ${r}`);
      for (const k of p.skills) {
        if (!reg.skills.has(k.skill)) problems.push(`${slug}: unknown skill ${k.skill}`);
        taught.set(k.skill, Math.max(taught.get(k.skill) ?? 0, levelRank(k.upTo as never)));
      }
    }
    // acyclic prerequisites
    const seen = new Map<string, number>();
    const visit = (s: string, trail: string[]) => {
      if (seen.get(s) === 2) return;
      if (seen.get(s) === 1) { problems.push(`course prerequisite cycle ${[...trail, s].join(" -> ")}`); return; }
      seen.set(s, 1);
      for (const p of plan[s]?.prerequisites ?? []) visit(p, [...trail, s]);
      seen.set(s, 2);
    };
    for (const s of Object.keys(plan)) visit(s, []);
    for (const sk of f.skills) if (!taught.has(sk.id)) problems.push(`skill ${sk.id} is taught by no course`);
    for (const r of f.roles) for (const q of r.requirements) if ((taught.get(q.skill) ?? 0) < levelRank(q.target)) problems.push(`role ${r.id} needs ${q.skill} at ${q.target} but no course reaches it`);
    expect(problems).toEqual([]);
  });
}

test("learning paths are valid, reference real courses and respect course prerequisites", () => {
  const dir = "content/paths";
  test.skip(!existsSync(dir), "no paths authored yet");
  const slugs = new Set(matrix.map((m) => m.slug));
  const plans: Record<string, { prerequisites: string[] }> = {};
  for (const s of ["ai", "sw", "lead", "career"]) { const p = `content/courses/_matrix/plan-${s}.json`; if (existsSync(p)) Object.assign(plans, JSON.parse(readFileSync(p, "utf8"))); }
  const problems: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = pathSchema.safeParse(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
    if (!r.success) { problems.push(`${f}: ${r.error.issues.slice(0, 3).map((i) => i.path.join(".") + " " + i.message).join("; ")}`); continue; }
    const p = r.data;
    if (f !== `${p.id}.json`) problems.push(`${f}: file name differs from id`);
    const order = p.steps.map((s) => s.course);
    order.forEach((c, i) => {
      if (!slugs.has(c)) problems.push(`${p.id}: unknown course ${c}`);
      for (const pre of plans[c]?.prerequisites ?? []) if (order.includes(pre) && order.indexOf(pre) > i) problems.push(`${p.id}: ${c} appears before its prerequisite ${pre}`);
    });
    for (const sk of p.skillsGained) if (reg.skillIds.size && !reg.skillIds.has(sk)) problems.push(`${p.id}: unknown skill ${sk}`);
    for (const r of p.roles) if (reg.roleIds.size && !reg.roleIds.has(r)) problems.push(`${p.id}: unknown role ${r}`);
  }
  expect(problems).toEqual([]);
});
