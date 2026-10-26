import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { PAGE_SIZE, catalogueHref, filterCourses, paginate, parseCatalogueQuery, sortCourses, type CardCourse } from "../../src/lib/learn/catalogue";
import { parseBlocks } from "../../src/lib/learn/markdown";
import * as src from "../../src/lib/learn/source";

const mk = (i: number, over: Partial<CardCourse> = {}): CardCourse => ({ slug: `course-${i}`, title: `Course number ${i}`, summary: `Summary ${i} about topic ${i % 3}`, school: ["ai", "sw", "lead", "career"][i % 4]!, cluster: `Cluster ${i % 3}`, level: ["beginner", "intermediate", "advanced"][i % 3]!, estimatedHours: 3, lessonCount: 8, moduleCount: 4, ...over });
const all = Array.from({ length: 30 }, (_, i) => mk(i));

test.describe("catalogue query parsing", () => {
  test("untrusted values are sanitised, unknown filters dropped", () => {
    expect(parseCatalogueQuery({ school: "evil", level: "expert", page: "-3", q: "  hello\u0000\u0007world  " })).toEqual({ q: "hello  world", school: "", cluster: "", level: "", page: 1 });
    expect(parseCatalogueQuery({ school: ["ai", "sw"], page: ["2", "9"] })).toMatchObject({ school: "ai", page: 2 });
    expect(parseCatalogueQuery({ page: "abc" }).page).toBe(1);
    expect(parseCatalogueQuery({ page: "99999999" }).page).toBe(1);
    expect(parseCatalogueQuery({ q: "x".repeat(500) }).q).toHaveLength(80);
    expect(parseCatalogueQuery({})).toEqual({ q: "", school: "", cluster: "", level: "", page: 1 });
  });
});

test.describe("filtering and pagination", () => {
  test("filters by school, cluster and level, and combines them", () => {
    expect(filterCourses(all, { q: "", school: "ai", cluster: "", level: "" }).every((c) => c.school === "ai")).toBe(true);
    expect(filterCourses(all, { q: "", school: "", cluster: "Cluster 1", level: "" }).every((c) => c.cluster === "Cluster 1")).toBe(true);
    const both = filterCourses(all, { q: "", school: "sw", cluster: "", level: "intermediate" });
    expect(both.every((c) => c.school === "sw" && c.level === "intermediate")).toBe(true);
    expect(filterCourses(all, { q: "", school: "", cluster: "Nope", level: "" })).toEqual([]);
  });

  test("search matches every term across title, summary, cluster and slug, ignoring case and accents", () => {
    const list = [mk(1, { title: "Café Prompt Design", summary: "Write prompts for models" }), mk(2, { title: "Spreadsheets", summary: "Habits" })];
    expect(filterCourses(list, { q: "cafe prompt", school: "", cluster: "", level: "" }).map((c) => c.slug)).toEqual(["course-1"]);
    expect(filterCourses(list, { q: "PROMPTS MODELS", school: "", cluster: "", level: "" })).toHaveLength(1);
    expect(filterCourses(list, { q: "prompt spreadsheets", school: "", cluster: "", level: "" })).toHaveLength(0);
    expect(filterCourses(list, { q: "course 2", school: "", cluster: "", level: "" }).map((c) => c.slug)).toEqual(["course-2"]);
  });

  test("a page holds at most PAGE_SIZE cards, never the whole catalogue", () => {
    const p = paginate(all, 1);
    expect(p.items).toHaveLength(PAGE_SIZE);
    expect(p).toMatchObject({ page: 1, pages: 3, total: 30, from: 1, to: 12 });
    expect(paginate(all, 3)).toMatchObject({ page: 3, from: 25, to: 30 });
    expect(paginate(all, 3).items).toHaveLength(6);
  });

  test("a page past the end clamps to the last page; an empty result is one empty page", () => {
    expect(paginate(all, 99).page).toBe(3);
    expect(paginate(all, 0).page).toBe(1);
    expect(paginate([], 5)).toEqual({ items: [], page: 1, pages: 1, total: 0, from: 0, to: 0 });
  });

  test("stable sort: school, cluster, level, title", () => {
    const s = sortCourses([mk(3, { school: "career" }), mk(1, { school: "ai", level: "advanced", title: "B" }), mk(2, { school: "ai", level: "beginner", title: "A", cluster: "Cluster 1" })]);
    expect(s.map((c) => c.slug)).toEqual(["course-2", "course-1", "course-3"]);
  });

  test("hrefs keep filters, omit empties and never echo unknown params", () => {
    expect(catalogueHref({})).toBe("/learn");
    expect(catalogueHref({ q: "ai", school: "ai", page: 2 })).toBe("/learn?q=ai&school=ai&page=2");
    expect(catalogueHref({ q: "ai", page: 3 }, { page: 1 })).toBe("/learn?q=ai");
    expect(catalogueHref({ q: "a b&c=d" })).toBe("/learn?q=a+b%26c%3Dd");
  });
});

test.describe("course text rendering (Markdown subset)", () => {
  test("paragraphs, lists, headings, code and tables become blocks; raw HTML stays text", () => {
    const blocks = parseBlocks("Intro line one\ncontinues here.\n\n## Heading\n\n- one\n- two\n\n1. first\n2. second\n\n> quoted\n\n```\nlet x = 1\n\nlet y = 2\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n<script>alert(1)</script>");
    expect(blocks.map((b) => b.t)).toEqual(["p", "h", "ul", "ol", "quote", "code", "table", "p"]);
    expect(blocks[0]).toEqual({ t: "p", text: "Intro line one continues here." });
    expect(blocks[5]).toEqual({ t: "code", text: "let x = 1\n\nlet y = 2" });
    expect(blocks[6]).toEqual({ t: "table", head: ["a", "b"], rows: [["1", "2"]] });
    expect(blocks[7]).toEqual({ t: "p", text: "<script>alert(1)</script>" });
  });

  test("an unterminated code fence and empty input do not throw or loop", () => {
    expect(parseBlocks("```\nnever closed")).toEqual([{ t: "code", text: "never closed" }]);
    expect(parseBlocks("")).toEqual([]);
    expect(parseBlocks("\n\n\n")).toEqual([]);
  });
});

test.describe("course source", () => {
  test("fixtures load only when LEARN_FIXTURE_DIR is set and slugs cannot traverse", () => {
    const prev = process.env.LEARN_FIXTURE_DIR;
    delete process.env.LEARN_FIXTURE_DIR;
    expect(src.courseBySlug("fixture-learning-basics")).toBeUndefined();
    process.env.LEARN_FIXTURE_DIR = join(process.cwd(), "tests/fixtures/courses");
    const c = src.courseBySlug("fixture-learning-basics");
    expect(c?.version).toBe("1.0.0");
    expect(src.allSummaries().some((s) => s.slug === "fixture-learning-basics")).toBe(true);
    expect(src.courseBySlug("../../etc/passwd")).toBeUndefined();
    expect(src.courseBySlug("Fixture-Learning-Basics")).toBeUndefined();
    expect(src.courseBySlug("")).toBeUndefined();
    if (prev === undefined) delete process.env.LEARN_FIXTURE_DIR;
    else process.env.LEARN_FIXTURE_DIR = prev;
  });
});
