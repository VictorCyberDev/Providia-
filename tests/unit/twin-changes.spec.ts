import { expect, test } from "@playwright/test";
import { assembleTwin, deriveChanges, type TwinEventRow } from "../../src/domain/twin";
import { application, base, GOAL, NOW, ROLE, skillNames } from "./twin-fixture";

const SKILL = ROLE.requirements[0]!.skill;
const inputOf = (over: Partial<Parameters<typeof deriveChanges>[0]> = {}) => ({ now: NOW, rows: [] as TwinEventRow[], notices: [], applications: [], career: null, skillNames, ...over });
const row = (kind: TwinEventRow["kind"], at: string, ref = SKILL, detail: string | null = null): TwinEventRow => ({ kind, at, ref, detail });

test.describe("what changed: derived from real timestamps only", () => {
  test("nothing recorded means nothing is said", () => {
    const c = deriveChanges(inputOf());
    expect(c.items).toEqual([]);
    const t = assembleTwin(base());
    expect(t.changes.availability).toBe("empty");
    expect(t.changes.data.items).toEqual([]);
    expect(t.changes.why).toMatch(/Nothing was recorded/);
  });

  test("events outside the window, in the future, or with a bad timestamp are not changes", () => {
    const c = deriveChanges(
      inputOf({
        rows: [
          row("evidence_recorded", "2026-09-01T00:00:00.000Z", SKILL, "assessment_passed"), // 54 days ago
          row("evidence_recorded", "2026-11-30T00:00:00.000Z", SKILL, "assessment_passed"), // future
          row("evidence_recorded", "not a date", SKILL, "assessment_passed"),
          row("evidence_recorded", "2026-10-24T00:00:00.000Z", SKILL, "assessment_passed"), // yesterday
        ],
      }),
    );
    expect(c.items.length).toBe(1);
    expect(c.items[0]!.text).toContain(skillNames[SKILL]!);
  });

  test("the window is configurable and `since` is computed from now", () => {
    const rows = [row("course_completed", "2026-10-10T00:00:00.000Z", "python-for-ai")];
    expect(deriveChanges(inputOf({ rows, windowDays: 7 })).items).toEqual([]);
    const wide = deriveChanges(inputOf({ rows, windowDays: 30 }));
    expect(wide.items.length).toBe(1);
    expect(wide.since).toBe("2026-09-25T10:00:00.000Z");
  });

  test("a claim is described as a claim, proof as proof", () => {
    const c = deriveChanges(inputOf({ rows: [row("evidence_recorded", "2026-10-24T00:00:00.000Z", SKILL, "self_declared"), row("evidence_recorded", "2026-10-23T00:00:00.000Z", SKILL, "project_accepted")] }));
    expect(c.items[0]!.text).toMatch(/your own claim, not proof/);
    expect(c.items[1]!.text).toMatch(/project was accepted/);
    expect(c.items[1]!.module).toBe("mastery");
  });

  test("an unknown evidence kind is not described rather than guessed", () => {
    expect(deriveChanges(inputOf({ rows: [row("evidence_recorded", "2026-10-24T00:00:00.000Z", SKILL, "mystery_kind")] })).items).toEqual([]);
  });

  test("lesson passes group per course, with the latest time", () => {
    const rows = [row("lesson_passed", "2026-10-20T00:00:00.000Z", "python-for-ai", "l1"), row("lesson_passed", "2026-10-22T00:00:00.000Z", "python-for-ai", "l2"), row("lesson_passed", "2026-10-21T00:00:00.000Z", "python-for-ai", "l3"), row("lesson_passed", "2026-10-21T00:00:00.000Z", "sql", "l1")];
    const c = deriveChanges(inputOf({ rows, courseTitles: { "python-for-ai": "Python for AI" } }));
    const py = c.items.find((i) => i.text.includes("Python for AI"))!;
    expect(py.text).toBe("You passed 3 lessons in Python for AI.");
    expect(py.at).toBe("2026-10-22T00:00:00.000Z");
    expect(c.items.find((i) => i.text.includes("sql"))?.text).toBe("You passed 1 lesson in sql."); // unknown title shows the slug, never an invented one
  });

  test("the career module's delta is used when it recorded a change, and a first snapshot is not a change", () => {
    const change = { summary: ["Coverage rose from 20% to 35%."], changedAt: "2026-10-23T12:00:00.000Z", first: false };
    const withDelta = deriveChanges(inputOf({ career: { goal: GOAL, diagnosis: null, change, lastSnapshotAt: change.changedAt } }));
    expect(withDelta.items[0]).toMatchObject({ module: "career", text: "Coverage rose from 20% to 35%." });
    const first = deriveChanges(inputOf({ career: { goal: GOAL, diagnosis: null, change: { ...change, first: true }, lastSnapshotAt: change.changedAt } }));
    expect(first.items).toEqual([]);
    const empty = deriveChanges(inputOf({ career: { goal: GOAL, diagnosis: null, change: { ...change, summary: [] }, lastSnapshotAt: change.changedAt } }));
    expect(empty.items).toEqual([]);
  });

  test("application dates become changes; only the retention lifecycle's notices count (not suggestions)", () => {
    const c = deriveChanges(
      inputOf({
        applications: [application({ createdAt: "2026-10-22T09:00:00.000Z", submittedAt: "2026-10-24T09:00:00.000Z", status: "submitted" })],
        notices: [
          { id: "n1", at: "2026-10-23T09:00:00.000Z", kind: "deadline", title: "Delta closes in 5 days", href: "/app/s/delta" },
          { id: "n2", at: "2026-10-23T10:00:00.000Z", kind: "match", title: "A new match for you" },
          { id: "n3", at: "2026-10-23T11:00:00.000Z", kind: "nudge", title: "Come back" },
        ],
      }),
    );
    expect(c.items.map((i) => i.text)).toEqual(["You marked Delta Scholarship as submitted.", "Delta closes in 5 days", "You started an application for Delta Scholarship."]);
  });

  test("newest first, deduplicated, capped at eight", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row("course_completed", `2026-10-${String(12 + i).padStart(2, "0")}T00:00:00.000Z`, `c${i}`));
    const c = deriveChanges(inputOf({ rows: [...rows, rows[0]!] }));
    expect(c.items.length).toBe(8);
    expect(c.items[0]!.at > c.items[7]!.at).toBe(true);
    expect(new Set(c.items.map((i) => i.id)).size).toBe(8);
  });

  test("signed out: the changes that exist on this device are still shown, marked partial", () => {
    const t = assembleTwin(base({ account: "offline", career: null, learning: null, interviews: null, launch: null, applications: [application({ createdAt: "2026-10-24T09:00:00.000Z" })] }));
    expect(t.changes.availability).toBe("partial");
    expect(t.changes.data.items.length).toBe(1);
    expect(t.changes.why).toMatch(/need your account/);
  });
});
