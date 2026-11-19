import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const m54 = read("supabase/migrations/0054_learn_accepted_projects_seam.sql");
const m59 = read("supabase/migrations/0059_mastery_course_tasks.sql");

/** Static contracts between the app code and the migrations (the SQL itself is proven by tests/sql/bridge-course-projects.sql). */
test.describe("the learn_accepted_projects seam", () => {
  test("Learn reads exactly the columns the view exposes, in the stand-in (0054) and the real view (0059)", () => {
    const ps = read("src/lib/learn/project-status.ts");
    expect(ps).toContain('from("learn_accepted_projects")');
    for (const col of ["user_id", "course_slug", "course_version"]) expect(ps).toContain(col);
    // `create or replace view` may only keep the leading columns and add at the end: both files must list the same columns in the same order.
    const order = ["as course_slug", "as course_version", "as submission_id", "as authority", "as accepted_at"];
    const at = (sql: string, token: string) => sql.indexOf(token);
    for (const sql of [m54]) expect(order.map((t) => at(sql, t))).toEqual([...order.map((t) => at(sql, t))].sort((a, b) => a - b));
    // 0059 takes user_id, authority from the joined rows unaliased and aliases the rest, in the same order
    const o59 = ["s.user_id", "as course_slug", "s.task_version as course_version", "s.id as submission_id", "d.authority", "as accepted_at"].map((t) => at(m59, t));
    expect(o59.every((i) => i > 0)).toBe(true);
    expect(o59).toEqual([...o59].sort((a, b) => a - b));
    expect(m54).toMatch(/null::uuid as user_id, null::text as course_slug, null::text as course_version, null::uuid as submission_id, null::text as authority, null::timestamptz as accepted_at/);
  });

  test("the view is service-role only and counts only accepted course PROJECT decisions bound to the submitted version", () => {
    for (const sql of [m54, m59]) {
      expect(sql).toMatch(/revoke all on public\.learn_accepted_projects from public, anon, authenticated/);
      expect(sql).toMatch(/grant select on public\.learn_accepted_projects to service_role/);
      expect(sql).not.toMatch(/to (anon|authenticated)\b[^;]*learn_accepted_projects|learn_accepted_projects to (anon|authenticated)/);
    }
    expect(m59).toMatch(/task_kind = 'course_project'/);
    expect(m59).toMatch(/outcome = 'accepted'/);
    expect(m59).toMatch(/replace\(s\.task_version, '\.', '-'\)/);
  });

  test("the mastery task kinds in code and in the database agree", () => {
    const tasks = read("src/domain/mastery/tasks.ts");
    for (const k of ["project", "simulation", "course_project", "course_simulation"]) {
      expect(tasks).toContain(`"${k}"`);
      expect(m59).toContain(`'${k}'`);
    }
  });
});

test.describe("wiring", () => {
  test("the lecturer's own modules name no Learn table: reads come through Learn's read port", () => {
    const state = read("src/lib/lecturer/state.ts");
    expect(state).not.toMatch(/\.from\(/);
    expect(state).not.toMatch(/adminDb/);
    const reads = read("src/lib/learn/lecturer-reads.ts");
    expect(reads).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
  });

  test("the lesson page mounts the panel as a client island for signed-in learners; the assessment page mounts it on the assessment surface", () => {
    const lesson = read("src/app/(web)/learn/[slug]/[lessonId]/page.tsx");
    expect(lesson).toContain("<LecturerPanel");
    expect(lesson).toMatch(/viewer\.kind === "in" && (?:\(|<div)/);
    expect(lesson).not.toMatch(/^"use client"/);
    const assess = read("src/app/app/learn/[slug]/assessment/page.tsx");
    expect(assess).toMatch(/<LecturerPanel[^>]*surface="assessment"/);
  });

  test("the submissions route never reads outcome, authority or reviewer from a course submission body", () => {
    const route = read("src/app/api/mastery/submissions/route.ts");
    const course = route.slice(route.indexOf("async function submitCourse"));
    expect(course).not.toMatch(/body\.(outcome|authority|reviewer|score|decision)/);
  });

  test("evidence is written only through the mastery service and Learn's recorder: the bridge adds no writer", () => {
    for (const f of ["src/lib/bridge/hooks.ts", "src/lib/bridge/register.ts", "src/lib/mastery/course.ts", "src/domain/mastery/course-tasks.ts"]) {
      expect(read(f), f).not.toMatch(/recordEvidence|record_learner_evidence|\.insert\(|\.rpc\(/);
    }
  });
});
