import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema } from "../../src/domain/learn/course";
import { MIN_ITEMS_PER_SKILL, gradeAssessment, itemOrder, meetsMark, permutation, serveItems } from "../../src/domain/learn/completion";

const course = courseSchema.parse(JSON.parse(readFileSync(join(__dirname, "../fixtures/courses/fixture-learning-basics.json"), "utf8")));
const items = course.assessment.items;
const SEED = "0123456789abcdef0123456789abcdef";
const ids = (seed = SEED) => itemOrder(course, seed);

/** The shown index that is correct for an item under a seed (what a perfect learner would click). */
const shownCorrect = (seed: string, id: string) => permutation(seed, id, 4).indexOf(items.find((i) => i.id === id)!.answer);
const perfect = (seed = SEED) => Object.fromEntries(ids(seed).map((id) => [id, shownCorrect(seed, id)]));
/** Answers that are right for the first n items of a skill-agnostic order and wrong elsewhere. */
function withCorrect(seed: string, correctIds: Set<string>): Record<string, number> {
  return Object.fromEntries(ids(seed).map((id) => [id, correctIds.has(id) ? shownCorrect(seed, id) : (shownCorrect(seed, id) + 1) % 4]));
}

test.describe("seeded shuffling", () => {
  test("a permutation is a true permutation and is deterministic", () => {
    for (const n of [1, 2, 4, 10]) {
      const p = permutation(SEED, "k", n);
      expect([...p].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(permutation(SEED, "k", n)).toEqual(p);
    }
  });

  test("different seeds and different keys give different orders", () => {
    const orders = new Set(Array.from({ length: 12 }, (_, i) => permutation(`seed-${i}-0123456789abcdef`, "k", 4).join()));
    expect(orders.size).toBeGreaterThan(3);
    expect(itemOrder(course, SEED)).not.toEqual(itemOrder(course, "ffffffffffffffffffffffffffffffff"));
    expect([...itemOrder(course, SEED)].sort()).toEqual(items.map((i) => i.id).sort());
  });
});

test.describe("served items never carry the key", () => {
  const served = serveItems(course, SEED, ids());
  const text = JSON.stringify(served);

  test("no answer or explanation field, and no explanation text, appears in what is served", () => {
    expect(served).toHaveLength(items.length);
    for (const s of served) expect(Object.keys(s).sort()).toEqual(["choices", "id", "module", "prompt", "skill"]);
    expect(text).not.toContain("explanation");
    expect(text).not.toContain('"answer"');
    for (const it of items) expect(text).not.toContain(it.explanation);
  });

  test("every item keeps exactly its four choices, only reordered", () => {
    for (const s of served) {
      const orig = items.find((i) => i.id === s.id)!;
      expect([...s.choices].sort()).toEqual([...orig.choices].sort());
    }
  });

  test("the served order is not the key order for all items (positions are shuffled per attempt)", () => {
    const moved = served.filter((s) => s.choices.join() !== items.find((i) => i.id === s.id)!.choices.join());
    expect(moved.length).toBeGreaterThan(0);
  });
});

test.describe("grading", () => {
  test("a perfect attempt scores 100% and passes; every skill passes", () => {
    const r = gradeAssessment(course, SEED, ids(), perfect());
    expect(r.ok && r.score).toBe(1);
    expect(r.ok && r.passed).toBe(true);
    expect(r.ok && r.skills.every((s) => s.passed)).toBe(true);
  });

  test("grading is deterministic and independent of shuffle: the same learner intent scores the same under any seed", () => {
    for (const seed of ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", SEED]) {
      const r = gradeAssessment(course, seed, ids(seed), perfect(seed));
      expect(r.ok && r.correct).toBe(items.length);
      const again = gradeAssessment(course, seed, ids(seed), perfect(seed));
      expect(again).toEqual(r);
    }
  });

  test("clicking the same shown position everywhere is not a free pass", () => {
    const allZero = Object.fromEntries(ids().map((id) => [id, 0]));
    const r = gradeAssessment(course, SEED, ids(), allZero);
    expect(r.ok && r.passed).toBe(false);
  });

  test("answering with ORIGINAL key positions (ignoring the shuffle) does not score as correct", () => {
    const byKey = Object.fromEntries(ids().map((id) => [id, items.find((i) => i.id === id)!.answer]));
    const r = gradeAssessment(course, SEED, ids(), byKey);
    // some positions coincide by chance, but the result must equal the shown-index grading of those picks, never a free 100%
    expect(r.ok && r.correct).toBeLessThan(items.length);
  });

  test("blank items are wrong, and reveal data is complete after grading", () => {
    const r = gradeAssessment(course, SEED, ids(), {});
    expect(r.ok && r.correct).toBe(0);
    expect(r.ok && r.answered).toBe(0);
    expect(r.ok && r.items.every((g) => g.chosen === null && g.explanation.length > 0 && g.correctShown >= 0 && g.correctShown <= 3)).toBe(true);
  });

  test("pass mark boundary: 70% needs 9 of 12 when 8 of 12 is 66.7%", () => {
    expect(meetsMark(8, 12, 0.7)).toBe(false);
    expect(meetsMark(9, 12, 0.7)).toBe(true);
    expect(meetsMark(7, 10, 0.7)).toBe(true);
    expect(meetsMark(0, 0, 0.7)).toBe(false);
    const eight = withCorrect(SEED, new Set(ids().slice(0, 8)));
    expect(gradeAssessment(course, SEED, ids(), eight)).toMatchObject({ ok: true, passed: false, correct: 8 });
    const nine = withCorrect(SEED, new Set(ids().slice(0, 9)));
    expect(gradeAssessment(course, SEED, ids(), nine)).toMatchObject({ ok: true, passed: true, correct: 9 });
  });

  for (const [name, payload, reason] of [
    ["an array", [0, 1, 2], "not-an-object"],
    ["null", null, "not-an-object"],
    ["a string", "all-correct", "not-an-object"],
    ["an unknown item id", { "item-99": 0 }, "unknown-item"],
    ["a prototype key", JSON.parse('{"__proto__": 1}') as unknown, "unknown-item"],
    ["a float choice", { "item-01": 1.5 }, "bad-choice"],
    ["a negative choice", { "item-01": -1 }, "bad-choice"],
    ["a choice of 4", { "item-01": 4 }, "bad-choice"],
    ["a numeric string", { "item-01": "1" }, "bad-choice"],
    ["a boolean", { "item-01": true }, "bad-choice"],
    ["an object choice", { "item-01": { a: 1 } }, "bad-choice"],
  ] as const) {
    test(`rejects ${name}`, () => {
      expect(gradeAssessment(course, SEED, ids(), payload)).toEqual({ ok: false, reason });
    });
  }

  test("a served item set that does not match the course (extra, missing or duplicate ids) is refused", () => {
    expect(gradeAssessment(course, SEED, ids().slice(1), {})).toEqual({ ok: false, reason: "item-set-mismatch" });
    expect(gradeAssessment(course, SEED, [...ids(), "item-99"], {})).toEqual({ ok: false, reason: "item-set-mismatch" });
    expect(gradeAssessment(course, SEED, [...ids().slice(1), ids()[1]!], {})).toEqual({ ok: false, reason: "item-set-mismatch" });
  });
});

test.describe("per-skill rule (answered >= 2 items and >= pass mark on that skill)", () => {
  const skillIds = (skill: string) => items.filter((i) => i.skill === skill).map((i) => i.id);
  const [A, B] = ["career.fixture-skill-a", "career.fixture-skill-b"];

  test("the fixture has at least two items per skill, as the rule needs", () => {
    expect(skillIds(A!).length).toBeGreaterThanOrEqual(MIN_ITEMS_PER_SKILL);
    expect(skillIds(B!).length).toBeGreaterThanOrEqual(MIN_ITEMS_PER_SKILL);
  });

  test("overall pass with one skill below the mark: only the strong skill passes", () => {
    const b = skillIds(B!);
    const correct = new Set(items.map((i) => i.id).filter((id) => !b.slice(0, 3).includes(id)));
    const r = gradeAssessment(course, SEED, ids(), withCorrect(SEED, correct));
    expect(r.ok && r.passed).toBe(true);
    expect(r.ok && r.skills.find((s) => s.skill === A)!.passed).toBe(true);
    expect(r.ok && r.skills.find((s) => s.skill === B)!.passed).toBe(false);
  });

  test("a skill left blank cannot pass even if the overall mark is met", () => {
    const b = new Set(skillIds(B!));
    const only = Object.fromEntries(ids().filter((id) => !b.has(id)).map((id) => [id, shownCorrect(SEED, id)]));
    const r = gradeAssessment(course, SEED, ids(), only);
    expect(r.ok && r.skills.find((s) => s.skill === B)!.answered).toBe(0);
    expect(r.ok && r.skills.find((s) => s.skill === B)!.passed).toBe(false);
  });

  test("answering only one item of a skill (even correctly) does not pass that skill", () => {
    const b = skillIds(B!);
    const correct = new Set(ids().filter((id) => !b.includes(id) || id === b[0]));
    const answers = Object.fromEntries([...correct].map((id) => [id, shownCorrect(SEED, id)]));
    const r = gradeAssessment(course, SEED, ids(), answers);
    const sb = r.ok ? r.skills.find((s) => s.skill === B)! : null;
    expect(sb?.answered).toBe(1);
    expect(sb?.passed).toBe(false);
  });

  test("blank items count against the skill's score", () => {
    const a = skillIds(A!);
    const answers = Object.fromEntries(a.slice(0, 2).map((id) => [id, shownCorrect(SEED, id)]));
    const r = gradeAssessment(course, SEED, ids(), answers);
    const sa = r.ok ? r.skills.find((s) => s.skill === A)! : null;
    expect(sa?.answered).toBe(2);
    expect(sa?.score).toBe(2 / a.length);
    expect(sa?.passed).toBe(false);
  });
});
