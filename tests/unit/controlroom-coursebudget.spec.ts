import { expect, test } from "@playwright/test";
import { CROSS_COURSE_LESSON_LIMIT, mergeReports } from "../../src/lib/control-room/course-quality-server";
import { buildCourseQuality } from "../../src/lib/control-room/course-quality";
import { AS_OF } from "./controlroom-fixtures";

test("above the lesson budget the quadratic duplicate check is skipped and said so, never silently reported as zero problems", () => {
  const one = (slug: string, ok: boolean) => ({ counts: { courses: 1, modules: 4, lessons: 10 } as never, matrixTotal: 2, authoredSlugs: [slug], missingSlugs: [], results: [{ slug, ok, problems: ok ? [] : ["only 3 lessons"] }], crossCourseProblems: [], passing: ok ? 1 : 0 });
  const merged = mergeReports([one("a", true), one("b", false)], [{ slug: "a" }, { slug: "b" }, { slug: "c" }]);
  expect(merged.passing).toBe(1);
  expect(merged.authoredSlugs).toEqual(["a", "b"]);
  expect(merged.missingSlugs).toEqual(["c"]);
  expect(merged.counts.lessons).toBe(20);
  expect(CROSS_COURSE_LESSON_LIMIT).toBeGreaterThan(0);
  const { tiles } = buildCourseQuality({ report: merged, crossCourseChecked: false, matrix: [], courses: [] }, AS_OF);
  expect(tiles.find((t) => t.id === "course-gate")!.detail).toContain("cross-course duplication not checked");
});
