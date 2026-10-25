import { expect, test } from "@playwright/test";
import type { EvidenceRecord } from "../../src/domain/career/types";
import { findRole } from "../../src/lib/career/framework";
import { learningPathFor, pickPath, stepStatus } from "../../src/lib/career/learning-path";
import type { LearningPath } from "../../src/domain/learn/path";
import { OFFERS, PATH, ROLE, course } from "./career-app-fixture";

const NOW = "2026-10-25T10:00:00.000Z";
let n = 0;
const ev = (skill: string, kind: EvidenceRecord["kind"], authority: EvidenceRecord["authority"] = "system"): EvidenceRecord => ({ id: `p${++n}`, skill, kind, authority, at: NOW });
const { role } = findRole(ROLE)!;
const FUND = ["ai.ai-concepts", "ai.generative-ai-capabilities"];
const PROMPT = ["ai.prompt-design", "ai.structured-outputs"];

const view = (evidence: EvidenceRecord[], paths: LearningPath[] = [PATH], offers = OFFERS) => learningPathFor(paths, role, offers, evidence)!;

test.describe("choosing the path for a role", () => {
  test("only a path mapped to the role is chosen; none means no path (not a guess)", () => {
    expect(pickPath([PATH], role).chosen?.id).toBe("ai-automation");
    expect(pickPath([{ ...PATH, roles: ["rag-engineer"] }], role).chosen).toBeNull();
    expect(learningPathFor([], role, OFFERS, [])).toBeNull();
  });
  test("with several candidates the one covering more of the role's requirement weight wins; the rest are listed as also mapped", () => {
    const thin: LearningPath = { ...PATH, id: "ai-thin", title: "Thin path", skillsGained: ["ai.ai-concepts"], steps: PATH.steps.slice(0, 3) };
    const r = pickPath([thin, PATH], role);
    expect(r.chosen?.id).toBe("ai-automation");
    expect(r.others.map((p) => p.id)).toEqual(["ai-thin"]);
    expect(view([], [thin, PATH]).alsoMapped).toEqual([{ id: "ai-thin", title: "Thin path" }]);
  });
  test("ties break deterministically (shorter path, then id)", () => {
    const a: LearningPath = { ...PATH, id: "b-path", steps: PATH.steps.slice(0, 4) };
    const b: LearningPath = { ...PATH, id: "a-path", steps: PATH.steps.slice(0, 4) };
    expect(pickPath([a, b], role).chosen?.id).toBe("a-path");
    expect(pickPath([b, a], role).chosen?.id).toBe("a-path");
  });
});

test.describe("remaining steps given what the learner has evidenced", () => {
  test("no evidence: nothing is done, the first course is next, and an unpublished course is flagged unavailable", () => {
    const v = view([]);
    expect(v.steps.map((s) => s.status)).toEqual(["not_started", "not_started", "not_started", "unavailable", "unavailable"]);
    expect(v.nextCourse).toBe("ai-fundamentals");
    expect(v.requiredTotal).toBe(4);
    expect(v.requiredDone).toBe(0);
    expect(v.requiredRemaining).toBe(4);
    expect(v.unavailable).toBe(2);
    expect(v.steps[3]!.title).toBeNull();
    expect(v.complete).toBe(false);
  });
  test("a step is done when its skills reach what its course establishes; the next course moves on", () => {
    const evidence = FUND.map((s) => ev(s, "assessment_passed"));
    const v = view(evidence);
    expect(v.steps[0]!.status).toBe("done");
    expect(v.requiredDone).toBe(1);
    expect(v.nextCourse).toBe("prompt-engineering-fundamentals");
  });
  test("lessons alone make a step in progress, not done; an earlier in-progress step stays next", () => {
    const evidence = [...FUND.map((s) => ev(s, "assessment_passed")), ev(PROMPT[0]!, "lesson_completed")];
    const v = view(evidence);
    expect(v.steps[1]!.status).toBe("in_progress");
    expect(v.nextCourse).toBe("prompt-engineering-fundamentals");
  });
  test("a claim does not count: self-declared skills leave the step not started", () => {
    const v = view(FUND.map((s) => ev(s, "self_declared", "learner")));
    expect(v.steps[0]!.status).toBe("not_started");
  });
  test("done is capped at 'assessed': a course that can reach 'demonstrated' is covered once its skills are assessed", () => {
    const evidence = ["ai.workflow-platform-integration", "ai.automation-workflow-design", "ai.api-and-json-handling"].map((s) => ev(s, "assessment_passed"));
    expect(view(evidence).steps[2]!.status).toBe("done");
    expect(view(evidence).steps[2]!.skills.every((s) => s.needed === "assessed" || s.needed === "demonstrated")).toBe(true);
  });
  test("one weak skill keeps a step open even when the others are evidenced", () => {
    const evidence = [ev(FUND[0]!, "assessment_passed"), ev(FUND[1]!, "lesson_completed")];
    expect(view(evidence).steps[0]!.status).toBe("in_progress");
  });
  test("forged evidence does not mark anything done", () => {
    const forged = FUND.map((s) => ev(s, "assessment_passed", "learner"));
    expect(view(forged).steps[0]!.status).toBe("not_started");
  });
  test("optional steps never block, and are only suggested after the required ones are covered or unavailable", () => {
    const openOptional = course("ai-email-workflows", "AI Email Workflows", [["ai.spreadsheet-and-email-automation", "assessed"], ["ai.guardrails", "assessed"]]);
    const offers = [...OFFERS, openOptional];
    const covered = [...FUND, ...PROMPT, "ai.workflow-platform-integration", "ai.automation-workflow-design", "ai.api-and-json-handling"].map((s) => ev(s, "assessment_passed"));
    const v = view(covered, [PATH], offers);
    // the last required step has an unpublished course, so required steps are done or unavailable and the optional course is next
    expect(v.requiredDone).toBe(3);
    expect(v.nextCourse).toBe("ai-email-workflows");
    expect(v.complete).toBe(false);
    const notYet = view(FUND.map((s) => ev(s, "assessment_passed")), [PATH], offers);
    expect(notYet.nextCourse).toBe("prompt-engineering-fundamentals");
  });
  test("when every required step is covered the path is complete and no course is pushed", () => {
    const allCourses = [...OFFERS, course("course-not-published-yet", "Late course", [["ai.guardrails", "assessed"], ["ai.ai-in-workflows", "assessed"]])];
    const covered = [...FUND, ...PROMPT, "ai.workflow-platform-integration", "ai.automation-workflow-design", "ai.api-and-json-handling", "ai.guardrails", "ai.ai-in-workflows"].map((s) => ev(s, "assessment_passed"));
    const v = view(covered, [PATH], allCourses);
    expect(v.complete).toBe(true);
    expect(v.requiredRemaining).toBe(0);
  });
  test("milestones and proof are carried through for display", () => {
    const v = view([]);
    expect(v.steps[2]!.milestone).toMatch(/multi-step workflow/);
    expect(v.proofGenerated.length).toBeGreaterThan(0);
  });
  test("stepStatus: an unpublished or missing course is unavailable", () => {
    expect(stepStatus(undefined, []).status).toBe("unavailable");
    expect(stepStatus({ ...OFFERS[0]!, published: false }, []).status).toBe("unavailable");
  });
});
