import { expect, test } from "@playwright/test";
import { diagnose, nextBestAction, skillState, validateFramework, type CareerFramework, type CourseOffer, type EvidenceRecord } from "../../src/domain/career";

const framework: CareerFramework = {
  info: { vertical: "t", version: "1", basis: "test fixture", reviewedOn: "2026-10-25" },
  competencies: [{ id: "c", name: "C", summary: "Fixture competency" }],
  skills: [
    { id: "t.python", name: "Python", summary: "Write and read Python programs for automation tasks.", competency: "c", prerequisites: [], related: [] },
    { id: "t.apis", name: "HTTP APIs", summary: "Call and consume HTTP APIs reliably from code.", competency: "c", prerequisites: ["t.python"], related: [] },
    { id: "t.llm-api", name: "LLM API integration", summary: "Integrate a hosted language model API into an application.", competency: "c", prerequisites: ["t.apis"], related: [] },
    { id: "t.eval", name: "Evaluation", summary: "Design checks that show whether an AI system output is acceptable.", competency: "c", prerequisites: [], related: [] },
  ],
  roles: [{
    id: "t-engineer", name: "Test Engineer", family: "f", summary: "Fixture role for the diagnosis tests.",
    requirements: [
      { skill: "t.llm-api", importance: "core", target: "demonstrated", why: "Builds the core feature by calling the model API." },
      { skill: "t.apis", importance: "core", target: "assessed", why: "Every integration is an HTTP call to a service." },
      { skill: "t.eval", importance: "important", target: "assessed", why: "Needs to show output quality is acceptable." },
    ],
  }],
};
const NOW = "2026-10-25T00:00:00Z";
let n = 0;
const ev = (skill: string, kind: EvidenceRecord["kind"], authority: EvidenceRecord["authority"]): EvidenceRecord => ({ id: `e${++n}`, skill, kind, authority, at: NOW });
const catalog: CourseOffer[] = [
  { slug: "python-fundamentals", title: "Python Fundamentals", published: true, skills: [{ skill: "t.python", upTo: "assessed" }], hasAssessment: true, hasProject: true, hasSimulation: false },
  { slug: "rest-api-development", title: "REST API Development", published: true, skills: [{ skill: "t.apis", upTo: "assessed" }], hasAssessment: true, hasProject: true, hasSimulation: false },
  { slug: "llm-apis", title: "LLM APIs", published: true, skills: [{ skill: "t.llm-api", upTo: "demonstrated" }], hasAssessment: true, hasProject: true, hasSimulation: false },
  { slug: "unpublished-eval", title: "Draft Eval", published: false, skills: [{ skill: "t.eval", upTo: "assessed" }], hasAssessment: true, hasProject: false, hasSimulation: false },
];

test.describe("evidence levels", () => {
  test("a learner's own claim reaches only 'exposed'; the strongest valid evidence wins", () => {
    expect(skillState("t.python", [ev("t.python", "self_declared", "learner")]).level).toBe("exposed");
    expect(skillState("t.python", [ev("t.python", "lesson_completed", "system"), ev("t.python", "assessment_passed", "system")]).level).toBe("assessed");
    expect(skillState("t.python", []).level).toBe("unknown");
  });
  test("forged evidence is ignored and reported: learners cannot accept their own project or pass an assessment", () => {
    const forged = [ev("t.python", "project_accepted", "learner"), ev("t.python", "assessment_passed", "learner"), ev("t.python", "external_validated", "system")];
    const st = skillState("t.python", forged);
    expect(st.level).toBe("unknown");
    expect(st.ignored).toHaveLength(3);
  });
  test("a record with a bad timestamp is invalid", () => {
    const bad = { ...ev("t.python", "assessment_passed", "system"), at: "not a date" };
    expect(skillState("t.python", [bad]).level).toBe("unknown");
  });
});

test.describe("diagnosis and readiness", () => {
  test("the fixture framework is structurally valid", () => expect(validateFramework(framework)).toEqual([]));

  test("no evidence on a core skill: Missing Skill, 0% coverage, and the explanation says why", () => {
    const d = diagnose(framework, "t-engineer", []);
    expect(d.label).toBe("Missing Skill");
    expect(d.coverage).toBe(0);
    expect(d.requirements.every((r) => r.status === "no_evidence")).toBe(true);
    expect(d.explanation.join(" ")).toMatch(/no evidence yet/);
    expect(d.explanation.join(" ")).toMatch(/not a prediction of being hired/);
  });

  test("a claim alone is Needs Evidence, never met", () => {
    const d = diagnose(framework, "t-engineer", [ev("t.llm-api", "self_declared", "learner"), ev("t.apis", "self_declared", "learner")]);
    expect(d.requirements.find((r) => r.skill === "t.apis")!.status).toBe("needs_evidence");
    expect(d.label).not.toBe("Ready");
    expect(d.explanation.join(" ")).toMatch(/only claimed/);
  });

  test("clicking through lessons is learning, not mastery", () => {
    const d = diagnose(framework, "t-engineer", ["t.llm-api", "t.apis", "t.eval"].map((s) => ev(s, "lesson_completed", "system")));
    expect(d.label).toBe("Building");
    expect(d.met).toEqual([]);
  });

  test("Ready needs every core and important requirement met by valid evidence", () => {
    const all = [ev("t.llm-api", "project_accepted", "rubric"), ev("t.apis", "assessment_passed", "system"), ev("t.eval", "assessment_passed", "system")];
    const d = diagnose(framework, "t-engineer", all);
    expect(d.label).toBe("Ready");
    expect(d.coverage).toBe(100);
    expect(d.gaps).toEqual([]);
    expect(diagnose(framework, "t-engineer", all.slice(0, 2)).label).not.toBe("Ready");
  });

  test("coverage gives partial credit toward targets and is deterministic", () => {
    const e = [ev("t.apis", "assessment_passed", "system")];
    const a = diagnose(framework, "t-engineer", e);
    const b = diagnose(framework, "t-engineer", [...e].reverse());
    expect(a.coverage).toBe(b.coverage);
    expect(a.coverage).toBeGreaterThan(0);
    expect(a.coverage).toBeLessThan(100);
  });

  test("gaps are ordered by importance then foundations first", () => {
    const d = diagnose(framework, "t-engineer", []);
    expect(d.gaps[0]).toBe("t.apis"); // core, shallower than llm-api
    expect(d.gaps.indexOf("t.llm-api")).toBeLessThan(d.gaps.indexOf("t.eval"));
  });

  test("ignored forged records are surfaced in the explanation", () => {
    const d = diagnose(framework, "t-engineer", [ev("t.apis", "assessment_passed", "learner")]);
    expect(d.requirements.find((r) => r.skill === "t.apis")!.status).toBe("no_evidence");
    expect(d.explanation.join(" ")).toMatch(/ignored/);
  });

  test("an unknown role is an error, not an empty diagnosis", () => expect(() => diagnose(framework, "nope", [])).toThrow());
});

test.describe("next best action", () => {
  test("takes the foundation first when a prerequisite is not yet practised", () => {
    const d = diagnose(framework, "t-engineer", []);
    const { primary } = nextBestAction(framework, d, [], catalog);
    expect(primary.kind).toBe("learn");
    expect(primary.skill).toBe("t.python");
    expect(primary.courseSlug).toBe("python-fundamentals");
    expect(primary.because.join(" ")).toMatch(/comes before/);
  });

  test("with prerequisites practised, a claimed skill must be verified by assessment", () => {
    const e = [ev("t.python", "exercise_completed", "system"), ev("t.apis", "exercise_completed", "system"), ev("t.llm-api", "self_declared", "learner")];
    const { primary } = nextBestAction(framework, diagnose(framework, "t-engineer", e), e, catalog);
    expect(primary.skill).toBe("t.apis");
    expect(primary.kind).toBe("assess");
  });

  test("assessed but the role wants demonstrated: build proof with a project", () => {
    const e = [ev("t.python", "assessment_passed", "system"), ev("t.apis", "assessment_passed", "system"), ev("t.llm-api", "assessment_passed", "system"), ev("t.eval", "assessment_passed", "system")];
    const { primary } = nextBestAction(framework, diagnose(framework, "t-engineer", e), e, catalog);
    expect(primary.kind).toBe("build_proof");
    expect(primary.skill).toBe("t.llm-api");
  });

  test("when no published course teaches a gap it says so honestly instead of inventing one", () => {
    const e = [ev("t.llm-api", "project_accepted", "rubric"), ev("t.apis", "assessment_passed", "system")];
    const { primary } = nextBestAction(framework, diagnose(framework, "t-engineer", e), e, catalog);
    expect(primary.kind).toBe("no_course");
    expect(primary.courseSlug).toBeNull();
  });

  test("everything met: apply", () => {
    const e = [ev("t.llm-api", "project_accepted", "rubric"), ev("t.apis", "assessment_passed", "system"), ev("t.eval", "assessment_passed", "system")];
    const { primary, queue } = nextBestAction(framework, diagnose(framework, "t-engineer", e), e, catalog);
    expect(primary.kind).toBe("apply");
    expect(queue).toEqual([]);
  });

  test("recommendations change after real progress (learning -> career feedback loop)", () => {
    const before = nextBestAction(framework, diagnose(framework, "t-engineer", []), [], catalog).primary;
    const e = [ev("t.python", "assessment_passed", "system")];
    const after = nextBestAction(framework, diagnose(framework, "t-engineer", e), e, catalog).primary;
    expect(after.skill).not.toBe(before.skill);
  });
});
