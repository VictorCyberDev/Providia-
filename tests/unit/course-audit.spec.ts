import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { auditCourses } from "../../src/domain/learn/course";
import { collectRegistry } from "../../src/domain/career/registry";

/**
 * The course quality gate. Always audits every authored course in content/courses.
 *   COURSE_SLUG=<slug>   audit just that course (authors use this while writing)
 *   COURSE_STRICT=1      additionally require ALL matrix courses to exist and every check to pass (the 200-course gate)
 */
const dir = "content/courses";
const fullMatrix = JSON.parse(readFileSync(`${dir}/_matrix/matrix.json`, "utf8"));
const shortManifestFile = `${dir}/_matrix/short-v1-approved.json`;
const shortMatrix = existsSync(shortManifestFile) ? JSON.parse(readFileSync(shortManifestFile, "utf8")) : [];
const matrix = [...fullMatrix, ...shortMatrix];
const only = process.env.COURSE_SLUG;
const files = readdirSync(dir).filter((f) => f.endsWith(".json") && (!only || f === `${only}.json`));
const raw = files.map((file) => ({ file, data: JSON.parse(readFileSync(`${dir}/${file}`, "utf8")) }));
const reg = collectRegistry();
const haveRegistry = reg.skillIds.size > 0;
const report = auditCourses(raw, matrix, haveRegistry ? reg.skillIds : undefined, reg.roleIds.size ? reg.roleIds : undefined);

test("every authored course passes the quality gate", () => {
  console.log(JSON.stringify({ counts: report.counts, authored: report.authoredSlugs.length, matrix: report.matrixTotal, passing: report.passing }));
  const lines = report.results.filter((r) => !r.ok).map((r) => `${r.slug}\n   - ${r.problems.join("\n   - ")}`);
  expect(lines.join("\n"), "failing courses").toBe("");
  expect(report.crossCourseProblems.join("\n"), "cross-course problems").toBe("");
});

test("every course matches its curriculum plan", () => {
  const bad: string[] = [];
  for (const { file, data } of raw) {
    const c = data as { slug: string; prerequisites?: string[]; level?: string; skills?: Array<{ skill: string }>; roles?: string[] };
    const school = matrix.find((m: { slug: string }) => m.slug === c.slug)?.school;
    const planFile = `${dir}/_matrix/plan-${school}.json`;
    if (!school || !existsSync(planFile)) continue;
    const plan = JSON.parse(readFileSync(planFile, "utf8"))[c.slug];
    if (!plan) { bad.push(`${file}: no plan entry`); continue; }
    const same = (a: unknown[] = [], b: unknown[] = []) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    if (c.level !== plan.level) bad.push(`${file}: level ${c.level} != plan ${plan.level}`);
    if (!same(c.prerequisites, plan.prerequisites)) bad.push(`${file}: prerequisites differ from plan`);
    if (!same((c.skills ?? []).map((s) => s.skill), (plan.skills ?? []).map((s: { skill: string }) => s.skill))) bad.push(`${file}: skills differ from plan`);
    if (!same(c.roles, plan.roles)) bad.push(`${file}: roles differ from plan`);
  }
  expect(bad.join("\n")).toBe("");
});

test("strict: all matrix courses exist and pass", () => {
  test.skip(!process.env.COURSE_STRICT, "set COURSE_STRICT=1 for the full 200-course gate");
  expect(report.missingSlugs, "courses still missing").toEqual([]);
  expect(report.passing).toBe(report.matrixTotal);
});
