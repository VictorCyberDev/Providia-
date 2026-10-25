import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { loadCourseQuality } from "../../src/lib/control-room/course-quality-server";
import { loadSitemapCounts } from "../../src/lib/control-room/discovery-server";
import { buildCourseQuality } from "../../src/lib/control-room/course-quality";
import { buildDiscovery } from "../../src/lib/control-room/sections/discovery";
import { AS_OF } from "./controlroom-fixtures";

/** The content-derived tiles against the real repository content (whatever courses exist now; nothing here names a specific course). */
test("course quality reflects the real audit of content/courses", () => {
  const q = loadCourseQuality();
  const files = readdirSync("content/courses").filter((f) => f.endsWith(".json"));
  expect(q.report.results.length).toBe(files.length);
  expect(q.report.passing).toBe(q.report.results.filter((r) => r.ok).length);
  const { tiles, tables } = buildCourseQuality(q, AS_OF);
  const gate = tiles.find((t) => t.id === "course-gate")!;
  expect(gate.state).toBe("ok");
  expect(gate.value).toBe(`${q.report.passing} of ${q.report.results.length} pass`);
  const failing = q.report.results.filter((r) => !r.ok).length;
  const failTable = tables.find((t) => t.id === "course-failing")!;
  expect(failTable.rows.length).toBe(Math.min(failing, 25));
  expect(tiles.find((t) => t.id === "course-matrix")!.value).toBe(`${q.report.authoredSlugs.length} of ${q.matrix.length}`);
});

test("sitemap counts agree with the discovery entity sitemaps", () => {
  const c = loadSitemapCounts();
  expect(c.rows.length).toBeGreaterThan(0);
  expect(c.totalListed).toBe(c.rows.reduce((s, r) => s + r.listed, 0));
  for (const r of c.rows) {
    if (!r.live) expect(r.listed, `${r.type} is not live so lists nothing`).toBe(0);
    expect(r.listed).toBeLessThanOrEqual(r.withOwnPage);
  }
  const view = buildDiscovery({ as_of: AS_OF, metrics: {} }, null, c, AS_OF);
  expect(view.tiles.find((t) => t.id === "sitemap-urls")!.value).toBe(new Intl.NumberFormat("en-GB").format(c.totalListed));
});
