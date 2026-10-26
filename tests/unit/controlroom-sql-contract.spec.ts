import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSection, SECTION_FUNCTION, SECTION_IDS, type SectionId } from "../../src/lib/control-room/loader";
import type { SectionView } from "../../src/lib/control-room/model";
import type { CourseQualityInput } from "../../src/lib/control-room/course-quality";

/**
 * SQL <-> TypeScript contract. Runs the REAL public.control_room_* functions on a migrated local Postgres with the same fixture rows
 * as tests/sql/controlroom-sections.sql, then feeds the JSON through the real loader and builders.
 * Skipped unless CR_SQL_DB names a database that already has migrations applied (scripts/rehearse-migrations.sh builds one):
 *   CR_SQL_DB=<db> PGHOST=/tmp PGPORT=5544 PGUSER=postgres npx playwright test --project=unit tests/unit/controlroom-sql-contract.spec.ts
 */
const DB = process.env.CR_SQL_DB;
test.skip(!DB, "CR_SQL_DB not set");
test.describe.configure({ mode: "serial" });

const sqlFile = readFileSync("tests/sql/controlroom-sections.sql", "utf8");
const fixtures = sqlFile.slice(0, sqlFile.indexOf("\ndo $$\n")).replace("\\set ON_ERROR_STOP on\n", "");
let json: Record<string, string> = {};

test.beforeAll(() => {
  const selects = SECTION_IDS.map((id) => `select '${id}' || E'\\t' || public.${SECTION_FUNCTION[id]}(pg_temp.now0())::text;`).join("\n");
  const dir = mkdtempSync(join(tmpdir(), "cr-contract-"));
  const file = join(dir, "contract.sql");
  writeFileSync(file, `${fixtures}\n${selects}\nrollback;\n`);
  const out = execFileSync("psql", ["-v", "ON_ERROR_STOP=1", "-X", "-q", "-At", "-d", DB!, "-f", file], { encoding: "utf8", maxBuffer: 20_000_000 });
  json = Object.fromEntries(out.split("\n").filter((l) => /^[a-z]+\t/.test(l)).map((l) => [l.slice(0, l.indexOf("\t")), l.slice(l.indexOf("\t") + 1)]));
});

const quality: CourseQualityInput = {
  report: { counts: {} as never, matrixTotal: 1, authoredSlugs: ["a"], missingSlugs: [], results: [{ slug: "a", ok: true, problems: [] }], crossCourseProblems: [], passing: 1 },
  matrix: [{ slug: "a", school: "ai", schoolName: "AI" }],
  courses: [{ slug: "a", title: "A", version: "1.0.0", reviewVolatility: "low", lastReviewed: "2026-09-01" }],
};
const deps = () => ({
  client: { read: async (fn: string) => JSON.parse(json[(Object.entries(SECTION_FUNCTION).find(([, f]) => f === fn)![0])]!) as unknown },
  loadCourseQuality: () => quality,
  loadSitemapCounts: () => ({ rows: [], totalListed: 0, catalogueDate: "2026-10-01" }),
});

const views = new Map<SectionId, SectionView>();
test("every real read model parses and builds a section with no unavailable tile", async () => {
  for (const id of SECTION_IDS) {
    const v = await loadSection(id, deps());
    views.set(id, v);
    expect(v.state, `${id}: ${JSON.stringify(v.tiles.filter((t) => t.state === "unavailable").map((t) => [t.id, t.reason]))}`).not.toBe("unavailable");
    for (const t of v.tiles) expect(t.state === "unavailable" ? t.reason : "", `${id}/${t.id}`).toBe("");
    for (const t of v.tables) expect(t.state === "unavailable" ? t.reason : "", `${id}/${t.id}`).toBe("");
  }
});

test("fixture numbers survive the SQL -> view-model round trip", async () => {
  const o = views.get("opportunity")!;
  expect(o.tiles.find((t) => t.id === "queue")!.value).toBe("3");
  expect(o.tiles.find((t) => t.id === "recheck-coverage")!.value).toBe("50% in 7 d");
  expect(o.tiles.find((t) => t.id === "deadline-not-found")!.value).toBe("1");
  const l = views.get("learning")!;
  expect(l.tables.find((t) => t.id === "enrollments-by-course")!.rows).toEqual([["course-a", "6"]]);
  expect(JSON.stringify(l)).not.toContain("course-b");
  const c = views.get("career")!;
  expect(c.tables.find((t) => t.id === "goals-by-role")!.rows).toEqual([["role-a", "6"]]);
  expect(JSON.stringify(c)).not.toContain("role-b");
  const b = views.get("billing")!;
  expect(b.tiles.find((t) => t.id === "plans")!.value).toBe("withheld");
});

test("no uuid or email appears in any real section output", () => {
  const text = JSON.stringify([...views.values()]);
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  expect(text).not.toContain("@secret.test");
});
