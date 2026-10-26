import { expect, test } from "@playwright/test";
import { FRAMEWORKS } from "../../src/domain/career/registry";
import { loadInterviews, questionCount } from "../../src/lib/launch/interviews";

/** The authored interview content itself: every set validates, and the whole bank meets the size and coverage bar. */
const { sets, errors } = loadInterviews({ fresh: true });
const ai = FRAMEWORKS.find((f) => f.info.vertical === "ai")!;

test.describe("authored interview content", () => {
  test("every set in content/interviews validates against the career registry", () => {
    expect(errors).toEqual([]);
  });

  test("at least 60 questions in total, across AI roles plus behavioural and scholarship/admissions sets", () => {
    expect(questionCount(sets)).toBeGreaterThanOrEqual(60);
    expect(sets.some((s) => s.kind === "behavioural")).toBe(true);
    expect(sets.some((s) => s.kind === "scholarship")).toBe(true);
  });

  test("every AI and Automation role has its own set of at least four questions, and every question names the skills it draws on", () => {
    for (const role of ai.roles) {
      const set = sets.find((s) => s.kind === "role" && s.roleId === role.id);
      expect(set, `no interview set for ${role.id}`).toBeTruthy();
      expect(set!.questions.length).toBeGreaterThanOrEqual(4);
      for (const q of set!.questions) expect(q.skills?.length).toBeGreaterThan(0);
    }
  });

  test("each question has a rubric of 3 to 5 criteria with descriptors, strong-answer points and red flags", () => {
    for (const s of sets) {
      for (const q of s.questions) {
        expect(q.rubric.length, q.id).toBeGreaterThanOrEqual(3);
        expect(q.rubric.length, q.id).toBeLessThanOrEqual(5);
        expect(q.strongAnswerDemonstrates.length, q.id).toBeGreaterThanOrEqual(2);
        expect(q.redFlags.length, q.id).toBeGreaterThanOrEqual(2);
        for (const c of q.rubric) expect(Object.keys(c.descriptors).sort(), `${q.id}/${c.id}`).toEqual(["adequate", "strong", "weak"]);
      }
    }
  });

  test("question ids and prompts are unique across the whole bank (originals, no duplicates)", () => {
    const ids = sets.flatMap((s) => s.questions.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
    const prompts = sets.flatMap((s) => s.questions.map((q) => q.prompt.toLowerCase()));
    expect(new Set(prompts).size).toBe(prompts.length);
  });

  test("the bank mixes formats and difficulties, so practice is not one shape", () => {
    const qs = sets.flatMap((s) => s.questions);
    expect(new Set(qs.map((q) => q.format)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(qs.map((q) => q.difficulty)).size).toBe(3);
  });

  test("no question promises an outcome or claims to predict hiring", () => {
    const text = JSON.stringify(sets).toLowerCase();
    for (const phrase of ["guaranteed to", "you will get the job", "probability of being hired", "chance of being hired"]) expect(text).not.toContain(phrase);
  });
});
