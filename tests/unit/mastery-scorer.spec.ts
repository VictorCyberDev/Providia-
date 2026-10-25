import { expect, test } from "@playwright/test";
import { normalizeText, publicAssessment, scoreAssessment, scoreItem, type AssessmentDef } from "../../src/domain/mastery/scorer";

const def: AssessmentDef = {
  id: "demo", version: "1.0.0", title: "Demo", skills: ["ai.demo"], threshold: 0.75,
  items: [
    { id: "m", type: "mcq", prompt: "pick", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: "b" },
    { id: "x", type: "multi", prompt: "pick many", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "c", text: "C" }], correct: ["a", "c"] },
    { id: "o", type: "order", prompt: "order", options: [{ id: "z", text: "Z" }, { id: "y", text: "Y" }, { id: "w", text: "W" }], correct: ["y", "z", "w"] },
    { id: "n", type: "numeric", prompt: "num", correct: 85, tolerance: 0.5 },
    { id: "s", type: "short", prompt: "short", accepted: ["Chunking"], patterns: ["^chunk(s|ing)?$"], points: 2 },
  ],
};

test.describe("assessment scorer", () => {
  test("a fully correct attempt scores 1 and passes", () => {
    const r = scoreAssessment(def, { m: "b", x: ["c", "a"], o: ["y", "z", "w"], n: "85", s: "  CHUNKING. " });
    expect(r.score).toBe(1);
    expect(r.passed).toBe(true);
    expect(r.possible).toBe(6);
  });

  test("points are weighted and the threshold is inclusive", () => {
    // 4 of 6 points = 0.667, below 0.75
    expect(scoreAssessment(def, { m: "b", x: ["a", "c"], o: ["y", "z", "w"], n: 85, s: "no" })).toMatchObject({ earned: 4, passed: false });
    // 5 of 6 = 0.833, passes (the short answer is worth 2)
    expect(scoreAssessment(def, { m: "b", x: ["a", "c"], o: ["y", "z", "w"], n: 1, s: "chunks" })).toMatchObject({ earned: 5, passed: true });
    const exact = { ...def, threshold: 4 / 6 };
    expect(scoreAssessment(exact, { m: "b", x: ["a", "c"], o: ["y", "z", "w"], n: 85, s: "no" }).passed).toBe(true);
  });

  test("multi-select needs exactly the right set: no partial credit, no duplicates, no extras", () => {
    const it = def.items[1];
    expect(scoreItem(it, ["a", "c"]).correct).toBe(true);
    expect(scoreItem(it, ["a"]).correct).toBe(false);
    expect(scoreItem(it, ["a", "b", "c"]).correct).toBe(false);
    expect(scoreItem(it, ["a", "a", "c"]).correct).toBe(false);
    expect(scoreItem(it, "a").correct).toBe(false);
  });

  test("ordering is positional", () => {
    const it = def.items[2];
    expect(scoreItem(it, ["y", "z", "w"]).correct).toBe(true);
    expect(scoreItem(it, ["z", "y", "w"]).correct).toBe(false);
    expect(scoreItem(it, ["y", "z"]).correct).toBe(false);
  });

  test("numeric answers honour tolerance, accept numeric strings with commas, and reject NaN and Infinity", () => {
    const it = def.items[3];
    expect(scoreItem(it, 85.5).correct).toBe(true);
    expect(scoreItem(it, 85.6).correct).toBe(false);
    expect(scoreItem(it, "85").correct).toBe(true);
    expect(scoreItem({ ...it, correct: 1500, tolerance: 0 } as never, "1,500").correct).toBe(true);
    expect(scoreItem(it, Number.NaN).correct).toBe(false);
    expect(scoreItem(it, Infinity).correct).toBe(false);
    expect(scoreItem(it, "").correct).toBe(false);
    expect(scoreItem(it, null).correct).toBe(false);
  });

  test("short answers are normalised (case, accents, edge punctuation, spacing) and can match by pattern", () => {
    expect(normalizeText("  Chúnking!! ")).toBe("chunking");
    const it = def.items[4];
    expect(scoreItem(it, "chunking").correct).toBe(true);
    expect(scoreItem(it, "Chunks").correct).toBe(true);
    expect(scoreItem(it, "chunking and more").correct).toBe(false);
    expect(scoreItem(it, "").correct).toBe(false);
    expect(scoreItem(it, "x".repeat(600)).correct).toBe(false);
    expect(scoreItem({ ...it, patterns: ["("] } as never, "nope").correct).toBe(false);
  });

  test("malformed attempts score zero and never throw", () => {
    for (const bad of [null, undefined, "x", 7, [], [1, 2], { m: { $gt: "" }, x: 5, o: "yzw", n: {}, s: ["chunking"] }] as unknown[]) {
      const r = scoreAssessment(def, bad as never);
      expect(r.score).toBe(0);
      expect(r.passed).toBe(false);
    }
    // inherited properties are not answers
    expect(scoreAssessment(def, JSON.parse('{"__proto__": {"m": "b"}}')).items[0].correct).toBe(false);
  });

  test("an assessment with no items never passes", () => {
    expect(scoreAssessment({ ...def, items: [] }, {}).passed).toBe(false);
  });

  test("the public projection carries no answer keys, accepted answers or explanations", () => {
    const withExplanation = { ...def, items: def.items.map((i) => ({ ...i, explanation: "SECRET-EXPLANATION" })) } as AssessmentDef;
    const pub = JSON.stringify(publicAssessment(withExplanation));
    expect(pub).not.toContain("SECRET-EXPLANATION");
    expect(pub).not.toContain("correct");
    expect(pub).not.toContain("accepted");
    expect(pub).not.toContain("patterns");
    // the ordering options are not listed in the answer order
    const order = publicAssessment(def).items.find((i) => i.id === "o")!.options!.map((o) => o.id);
    expect(order).not.toEqual(["y", "z", "w"]);
  });
});
