import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { shortCourseSchema, wordCount } from "../../src/domain/learn/course";

const draftPath = "content/courses/_drafts/google-search-console-basics.json";
const draft = JSON.parse(readFileSync(draftPath, "utf8"));
const approved = JSON.parse(readFileSync("content/courses/_matrix/short-v1-approved.json", "utf8"));
const historical = JSON.parse(readFileSync("content/courses/_matrix/matrix.json", "utf8"));

test("the new GSC course conforms to the independent short-v1 contract", () => {
  const parsed = shortCourseSchema.safeParse(draft);
  expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues)).toBe(true);
  if (!parsed.success) return;
  const c = parsed.data;
  expect(c.modules.flatMap(m => m.lessons)).toHaveLength(3);
  expect(c.modules.flatMap(m => m.lessons).reduce((n, l) => n + l.minutes, 0)).toBe(45);
  for (const lesson of c.modules.flatMap(m => m.lessons)) {
    expect(wordCount(lesson.explanation)).toBeGreaterThanOrEqual(200);
    expect(new Set(lesson.checkpoint.flatMap(q => q.choices)).size).toBeGreaterThanOrEqual(4);
  }
  expect(c.assessment.items).toHaveLength(6);
  expect(c.project.rubric.reduce((n, criterion) => n + criterion.weight, 0)).toBeCloseTo(1, 4);
});

test("course links to original accessible diagram assets that exist on disk", () => {
  for (const m of draft.modules) {
    expect(m.visual.src).toMatch(/^\/course-assets\/[a-z0-9-]+\.svg$/);
    const svg = `public${m.visual.src}`;
    expect(existsSync(svg)).toBe(true);
    const content = readFileSync(svg, "utf8");
    expect(content).toContain("<title");
    expect(content).toContain("<desc");
    expect(m.visual.alt.length).toBeGreaterThanOrEqual(30);
    expect(m.visual.textAlternative.length).toBeGreaterThanOrEqual(80);
    expect(m.visual.rights).toMatch(/original|licensed/i);
  }
});

test("draft remains unpublished and doesn't overwrite existing full-course slug", () => {
  expect(historical.some((course: { slug: string }) => course.slug === draft.slug)).toBe(false);
  expect(approved.some((course: { slug: string }) => course.slug === draft.slug)).toBe(false);
  expect(existsSync(`content/courses/${draft.slug}.json`)).toBe(false);
});
