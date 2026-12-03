import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { auditCourses, shortCourseSchema } from "../../src/domain/learn/course.ts";

const drafts = ["verify-one-scholarship-deadline", "google-search-console-basics"];
const approved = JSON.parse(readFileSync("content/courses/_matrix/short-v1-approved.json", "utf8"));
const fullMatrix = JSON.parse(readFileSync("content/courses/_matrix/matrix.json", "utf8"));
const matrix = Array.isArray(fullMatrix) ? fullMatrix : fullMatrix.entries ?? fullMatrix.courses ?? [];
const read = (path) => readFileSync(path, "utf8");
const courses = drafts.map((slug) => shortCourseSchema.parse(JSON.parse(read(`content/courses/_drafts/${slug}.json`))));

test("both drafts pass project canonical schema and editorial structure audit, without becoming catalogue entries", () => {
  assert.equal(approved.length, 0);
  const draftEntries = courses.map((c, i) => ({ n: i + 1, slug: c.slug, title: c.title, school: c.school, schoolName: c.school, cluster: c.cluster }));
  const auditMatrix = [...matrix, ...draftEntries].filter((x, i, a) => a.findIndex((m) => m.slug === x.slug) === i);
  for (const c of courses) for (const slug of [...c.prerequisites, ...c.nextCourses]) {
    assert.ok(existsSync(`content/courses/${slug}.json`), `unknown linked full course ${slug}`);
    if (!auditMatrix.some((m) => m.slug === slug)) auditMatrix.push({ slug });
  }
  const result = auditCourses(courses.map((c) => ({ file: c.slug + ".json", data: c })), auditMatrix);
  assert.equal(result.passing, courses.length, JSON.stringify(result.results));
  assert.deepEqual(result.crossCourseProblems, []);
  for (const c of courses) {
    assert.ok(!existsSync(`content/courses/${c.slug}.json`));
    for (const m of c.modules) assert.ok(existsSync("public" + m.visual.src));
  }
});

test("evidence practice arithmetic preserves date rollover and separate scope denominators", () => {
  const csv = read("public/course-assets/scholarship-deadline-triage/practice-sources.csv");
  assert.match(csv, /2027-01-12 00:30,UTC\+02:00/);
  assert.equal(new Date("2027-01-12T00:30:00+02:00").toISOString(), "2027-01-11T22:30:00.000Z");
  const packet = read("public/course-assets/search-console-evidence-lab/practice.md");
  assert.match(packet, /1500 \| 33/);
  assert.match(packet, /2000 \| 30/);
  assert.match(packet, /450 \| 9/);
  const pct = (clicks, impressions) => (100 * clicks / impressions).toFixed(1);
  assert.deepEqual([pct(33, 1500), pct(30, 2000), pct(9, 450)], ["2.2", "1.5", "2.0"]);
  assert.equal(30 - [7, 5, 4, 3, 1].reduce((a, b) => a + b), 10);
});
