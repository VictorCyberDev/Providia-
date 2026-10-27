import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * My learning must degrade one block at a time. A failed database read used to replace the whole page with "temporarily unavailable", which also
 * hid the course suggestions that need no database. These checks keep the structure: independent Suspense blocks, a per-block problem note with a
 * retry, and suggestions that come from the curriculum.
 */
const src = readFileSync("src/app/app/learn/page.tsx", "utf8");

test("each data block streams behind its own Suspense boundary", () => {
  expect(src.match(/<Suspense\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  expect(src).toContain("<InProgress");
  expect(src).toContain("<Certificates");
});

test("a failed read shows a one-line note with a retry, never the whole-page warning", () => {
  expect(src).not.toMatch(/Your learning is temporarily unavailable/);
  expect(src).toMatch(/function BlockProblem/);
  expect(src).toMatch(/Try again/);
  // the page function itself never awaits the database: only signed-in state
  const page = src.slice(src.indexOf("export default async function MyLearning"), src.indexOf("function BlockSkeleton"));
  expect(page).not.toMatch(/store\.(enrollments|certificates)/);
});

test("course suggestions come from the curriculum, not the database, and every one links to its course", () => {
  const sug = src.slice(src.indexOf("function Suggestions"), src.indexOf("async function InProgress"));
  expect(sug).toContain("allSummaries");
  expect(sug).not.toMatch(/learnDeps|store\./);
  expect(sug).toMatch(/href=\{`\/learn\/\$\{c\.slug\}`\}/);
});
