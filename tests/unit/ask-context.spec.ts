import { expect, test } from "@playwright/test";
import { answerLocally, describeAskContext, sanitizeAskContext } from "../../src/domain/ask/context";
import { buildMessages } from "../../src/lib/ai/prompts";

test.describe("Ask context", () => {
  test("only allow-listed, bounded fields survive; documents, text and ids do not", () => {
    const c = sanitizeAskContext({ page: "application", opportunityId: "cw-2027", educationCountry: "NG", level: "undergraduate", field: "Biology", email: "a@b.c", documentText: "SECRET", passport: "A1", next: { title: "Get your transcript", explanation: "x".repeat(900), token: "t" }, requirements: [{ label: "Transcript", status: "missing", file: "bytes" }] });
    expect(Object.keys(c).sort()).toEqual(["educationCountry", "field", "level", "next", "opportunityId", "page", "requirements"]);
  });
  test("oversize text is truncated, hostile ids and pages are dropped", () => {
    const c = sanitizeAskContext({ page: "admin", opportunityId: "../../etc", educationCountry: "Nigeria", level: "phd", next: { title: "t", explanation: "e".repeat(900) } });
    expect(c.page).toBeUndefined();
    expect(c.opportunityId).toBeUndefined();
    expect(c.educationCountry).toBeUndefined();
    expect(c.level).toBeUndefined();
    expect(c.next?.explanation.length).toBe(300);
    expect(sanitizeAskContext("nope")).toEqual({});
  });
  test("'What should I do next?' returns the specific, grounded next step", () => {
    const a = answerLocally("What should I do next?", { next: { title: "Get your official transcript", explanation: "Commonwealth Scholarship closes in 12 days." } });
    expect(a).toBe("Get your official transcript. Commonwealth Scholarship closes in 12 days.");
  });
  test("'Why is this a strong match?' uses the shown reasons and names what is missing", () => {
    const a = answerLocally("Why is this a strong match?", { match: { headline: "Promising match", why: "Your education level and field fit. Add your GPA to check one academic requirement." } });
    expect(a).toMatch(/Your education level and field fit/);
    expect(a).toMatch(/Add your GPA/);
  });
  test("anything else goes to the model or the official page, never a guessed local answer", () => {
    expect(answerLocally("Do I have to pay to apply?", { next: { title: "t", explanation: "e" } })).toBeNull();
    expect(answerLocally("What should I do next?", {})).toBeNull();
  });
  test("the model prompt carries the safe context and no raw client fields", () => {
    const { messages } = buildMessages({ task: "ask", question: "What next?", context: { next: { title: "Get your transcript", explanation: "Closes in 12 days." }, educationCountry: "NG", secret: "LEAK", documentText: "LEAK" } });
    const sys = messages[0]!.content;
    expect(sys).toMatch(/Get your transcript/);
    expect(sys).toMatch(/studies in NG/);
    expect(sys).not.toMatch(/LEAK/);
  });
  test("describe is empty for empty context", () => {
    expect(describeAskContext({})).toBe("");
  });
});

import { existsSync } from "node:fs";
import { learningFor, shouldRevealCareer } from "../../src/domain/actions/learning";
import { resolveRequirements } from "../../src/domain/requirements/resolver";
import { app, ctxOf, opp, STUDENTS } from "./context-fixture";
import { completenessOf } from "../../src/domain/context/completeness";

test.describe("contextual learning, career and profile completeness", () => {
  const r = (docs: Array<{ id: string; type: string }> = [], a = app()) => resolveRequirements({ userContext: ctxOf(STUDENTS.usUg), opportunity: opp({ country: "XX" }), application: a, evidence: { documents: docs, cvExists: false } });
  test("an open statement or CV surfaces a real course, a finished one does not", () => {
    const open = learningFor(r());
    expect(open.map((l) => l.courseSlug).sort()).toEqual(["cv-and-resume-mastery", "personal-statements"]);
    for (const l of open) expect(existsSync(`content/courses/${l.courseSlug}.json`), l.courseSlug).toBe(true);
    const done = learningFor(r([{ id: "c", type: "cv" }], app({ statement: { text: "x", savedAt: 1 } })));
    expect(done).toEqual([]);
  });
  test("an interview in the official process adds interview preparation", () => {
    const l = learningFor([], true);
    expect(l[0]).toMatchObject({ courseSlug: "scholarship-interview-preparation" });
    expect(existsSync("content/courses/scholarship-interview-preparation.json")).toBe(true);
  });
  test("career is revealed after activation, not to a brand-new user", () => {
    expect(shouldRevealCareer({ saved: 0, applications: 0 })).toBe(false);
    expect(shouldRevealCareer({ saved: 1, applications: 0 })).toBe(true);
    expect(shouldRevealCareer({ saved: 0, applications: 1 })).toBe(true);
    expect(shouldRevealCareer({ saved: 0, applications: 0, hasCareerGoal: true })).toBe(true);
  });
  test("completeness is outcome-oriented, never a percentage", () => {
    const c = completenessOf(ctxOf({ ...STUDENTS.usUg, cgpa: null }));
    expect(c.headline).toBe("Enough information to find matches.");
    expect(c.next[0]).toMatchObject({ key: "result", text: "Add your GPA to verify more scholarships." });
    expect(JSON.stringify(c)).not.toMatch(/%/);
    expect(completenessOf(ctxOf({})).headline).toMatch(/Add a little more/);
    expect(completenessOf(ctxOf(STUDENTS.nigerianUg)).next.map((n) => n.key)).toContain("citizenship");
  });
});
