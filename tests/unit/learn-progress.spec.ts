import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema, auditCourses, type Course } from "../../src/domain/learn/course";
import { LESSON_PASS_THRESHOLD, checkpointForDisplay, courseProgress, flattenLessons, formatMinutes, lessonNeighbours, resumeTarget, scoreCheckpoint, type LessonProgressRow } from "../../src/domain/learn/progress";

const fixture = JSON.parse(readFileSync(join(__dirname, "../fixtures/courses/fixture-learning-basics.json"), "utf8")) as unknown;
const course = courseSchema.parse(fixture);
const lessons = flattenLessons(course);
const row = (lessonId: string, score: number, attempts = 1, passed = score >= LESSON_PASS_THRESHOLD): LessonProgressRow => ({ lessonId, passed, bestScore: score, attempts });

test.describe("fixture course", () => {
  test("is schema-valid and passes the course audit apart from matrix membership", () => {
    const report = auditCourses([{ file: "fixture-learning-basics.json", data: fixture }], [{ n: 1, slug: "fixture-learning-basics", title: course.title, school: "career", schoolName: "Career", cluster: "Test fixtures" }]);
    expect(report.results[0]!.problems.filter((p) => !/words/.test(p))).toEqual([]);
    expect(lessons).toHaveLength(8);
    expect(course.modules).toHaveLength(4);
  });
});

test.describe("checkpoint scoring is server-side and strict", () => {
  const lesson = course.modules[0]!.lessons[1]!; // three questions
  const key = lesson.checkpoint.map((q) => q.answer);

  test("scores the key as 100% and passes", () => {
    const r = scoreCheckpoint(lesson, key);
    expect(r.ok && r.score).toBe(1);
    expect(r.ok && r.passed).toBe(true);
  });

  test("threshold: 2 of 3 passes (0.667 >= 0.6), 1 of 3 does not", () => {
    const wrong = (i: number) => (key[i]! + 1) % 4;
    const two = scoreCheckpoint(lesson, [key[0], key[1], wrong(2)]);
    expect(two.ok && two.passed).toBe(true);
    const one = scoreCheckpoint(lesson, [key[0], wrong(1), wrong(2)]);
    expect(one.ok && one.passed).toBe(false);
  });

  test("blank answers count as wrong and never pass", () => {
    const r = scoreCheckpoint(lesson, [null, null, null]);
    expect(r.ok && r.correct).toBe(0);
    expect(r.ok && r.passed).toBe(false);
  });

  test("a single-question lesson must be answered correctly", () => {
    const one = { checkpoint: [{ question: "Q?", choices: ["a", "b", "c", "d"], answer: 2, explanation: "e" }] };
    expect(scoreCheckpoint(one, [2])).toMatchObject({ ok: true, passed: true });
    expect(scoreCheckpoint(one, [1])).toMatchObject({ ok: true, passed: false });
  });

  for (const [name, payload, reason] of [
    ["not an array", { 0: 1 }, "not-an-array"],
    ["a string", "0,1,2", "not-an-array"],
    ["null", null, "not-an-array"],
    ["a completed flag instead of answers", { completed: true }, "not-an-array"],
    ["too few answers", [0], "wrong-length"],
    ["padded with extra answers", [...key, 0], "wrong-length"],
    ["empty", [], "wrong-length"],
    ["out of range high", [4, 0, 0], "bad-choice"],
    ["negative", [-1, 0, 0], "bad-choice"],
    ["a float", [0.5, 0, 0], "bad-choice"],
    ["a numeric string", ["1", 0, 0], "bad-choice"],
    ["NaN", [Number.NaN, 0, 0], "bad-choice"],
    ["Infinity", [Number.POSITIVE_INFINITY, 0, 0], "bad-choice"],
    ["a boolean", [true, 0, 0], "bad-choice"],
    ["undefined entries", [undefined, 0, 0], "bad-choice"],
    ["a nested array", [[1], 0, 0], "bad-choice"],
  ] as const) {
    test(`rejects ${name}`, () => {
      expect(scoreCheckpoint(lesson, payload)).toEqual({ ok: false, reason });
    });
  }
});

test.describe("what a page may show before an attempt", () => {
  test("the display projection contains questions and choices only", () => {
    for (const l of lessons.map((x) => course.modules.flatMap((m) => m.lessons).find((y) => y.id === x.id)!)) {
      const shown = checkpointForDisplay(l);
      const text = JSON.stringify(shown);
      expect(text).not.toContain("explanation");
      expect(text).not.toContain("answer");
      for (const q of l.checkpoint) expect(text).not.toContain(q.explanation);
      expect(Object.keys(shown[0]!).sort()).toEqual(["choices", "question"]);
    }
  });
});

test.describe("course progress from stored rows", () => {
  test("empty progress", () => {
    const p = courseProgress(course, []);
    expect(p.lessonsPassed).toBe(0);
    expect(p.percent).toBe(0);
    expect(p.allLessonsPassed).toBe(false);
    expect(p.minutesRemaining).toBe(p.minutesTotal);
    expect(p.meanBestScore).toBeNull();
  });

  test("a row below the threshold is attempted, not passed, even if a stored flag says passed", () => {
    const p = courseProgress(course, [row(lessons[0]!.id, 0.2, 3, true)]);
    expect(p.states[lessons[0]!.id]).toBe("attempted");
    expect(p.lessonsPassed).toBe(0);
  });

  test("a row from a lesson that is not in this version is ignored", () => {
    const p = courseProgress(course, [row("not-a-lesson", 1)]);
    expect(p.lessonsPassed).toBe(0);
    expect(Object.keys(p.states)).toHaveLength(lessons.length);
  });

  test("passing every lesson completes the lesson requirement; one short does not", () => {
    const all = lessons.map((l) => row(l.id, 1));
    expect(courseProgress(course, all).allLessonsPassed).toBe(true);
    expect(courseProgress(course, all).percent).toBe(100);
    expect(courseProgress(course, all.slice(1)).allLessonsPassed).toBe(false);
    expect(courseProgress(course, [...all, row(lessons[0]!.id, 0.1, 1, false)]).allLessonsPassed).toBe(true); // best score is kept
  });

  test("duplicate rows keep the best score", () => {
    const p = courseProgress(course, [row(lessons[0]!.id, 0.3, 2), row(lessons[0]!.id, 0.9, 1)]);
    expect(p.states[lessons[0]!.id]).toBe("passed");
  });

  test("percent floors and module counts add up", () => {
    const p = courseProgress(course, [row(lessons[0]!.id, 1), row(lessons[1]!.id, 1), row(lessons[2]!.id, 1)]);
    expect(p.percent).toBe(Math.floor((3 / 8) * 100));
    expect(p.modules.map((m) => m.lessonsPassed)).toEqual([2, 1, 0, 0]);
    expect(p.meanBestScore).toBe(1);
  });

  test("resume: last opened unfinished lesson, else first unfinished, else null", () => {
    const some = courseProgress(course, [row(lessons[0]!.id, 1)]);
    expect(resumeTarget(course, some, lessons[4]!.id)?.id).toBe(lessons[4]!.id);
    expect(resumeTarget(course, some, lessons[0]!.id)?.id).toBe(lessons[1]!.id); // last opened one is already passed
    expect(resumeTarget(course, some, "stale-id-from-old-version")?.id).toBe(lessons[1]!.id);
    expect(resumeTarget(course, some, null)?.id).toBe(lessons[1]!.id);
    const done = courseProgress(course, lessons.map((l) => row(l.id, 1)));
    expect(resumeTarget(course, done, lessons[3]!.id)).toBeNull();
  });

  test("neighbours and formatting", () => {
    expect(lessonNeighbours(course, lessons[0]!.id)).toMatchObject({ previous: null, next: { id: lessons[1]!.id } });
    expect(lessonNeighbours(course, lessons[7]!.id).next).toBeNull();
    expect(lessonNeighbours(course, "nope").current).toBeNull();
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(120)).toBe("2 h");
    expect(formatMinutes(135)).toBe("2 h 15 min");
    expect(formatMinutes(-5)).toBe("0 min");
  });
});

test.describe("migration mirrors the domain constants", () => {
  test("the SQL lesson threshold equals LESSON_PASS_THRESHOLD", () => {
    const sql = readFileSync(join(__dirname, "../../supabase/migrations/0050_learn_enrollment_progress.sql"), "utf8");
    const m = /learn_lesson_threshold\(\) returns numeric[^$]*\$\$ select ([0-9.]+)::numeric \$\$/.exec(sql);
    expect(Number(m?.[1])).toBe(LESSON_PASS_THRESHOLD);
    expect(sql).toContain("best_score >= 0.6");
  });
});

export type { Course };
