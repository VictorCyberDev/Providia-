import { expect, test } from "@playwright/test";
import { getAssessment, loadAssessments, loadProjects, loadSimulations, publicRubric, referencedSkills, taskFor } from "../../src/lib/mastery/content";
import { runChecks } from "../../src/domain/mastery/rubric";
import { decide } from "../../src/domain/mastery/policy";
import { publicAssessment, scoreAssessment } from "../../src/domain/mastery/scorer";
import { SKILL_ID } from "../../src/domain/mastery/rubric";
import { SOLUTION_EXTRAS, solveFromRubric } from "../../src/lib/mastery/testing";

const sims = loadSimulations();
const projects = loadProjects();

test.describe("authored mastery content", () => {
  test("at least six complete work simulations load and validate", () => {
    expect(sims.length).toBeGreaterThanOrEqual(6);
    for (const s of sims) {
      expect(s.stages.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.syntheticNotice, s.id).toMatch(/synthetic/i);
      expect(s.rubric.checks.length, s.id).toBeGreaterThanOrEqual(4);
      expect(s.rubric.judged.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.skills.every((k) => SKILL_ID.test(k) && k.startsWith("ai.")), s.id).toBe(true);
      for (const st of s.stages) for (const i of st.inputs) expect(i.content.length, `${s.id}/${i.id}`).toBeGreaterThan(50);
    }
  });

  test("every skill id the content references is listed for reconciliation", () => {
    const ids = referencedSkills();
    expect(ids.length).toBeGreaterThanOrEqual(6);
    expect(ids).toContain("ai.rag-pipeline-design");
  });

  test("every simulation maps to the mandated task types", () => {
    const ids = sims.map((s) => s.id);
    for (const want of ["ai-invoice-process-automation", "ai-support-triage-workflow", "ai-llm-response-evaluation", "ai-rag-pipeline-build", "ai-agent-workflow-design", "ai-data-problem-investigation", "ai-feature-specification"]) expect(ids).toContain(want);
  });

  test("an empty submission passes no required check of any task and can never be accepted", () => {
    for (const t of [...sims, ...projects]) {
      const checks = runChecks(t.rubric, {});
      expect(checks.every((c) => !c.passed), t.id).toBe(true);
      const d = decide({ rubric: t.rubric, submitterId: "u", checks, aiProposal: Object.fromEntries(t.rubric.judged.map((j) => [j.id, 1])) });
      expect(d.outcome, t.id).toBe("needs_revision");
    }
  });

  for (const t of [...sims, ...projects]) {
    test(`${t.id}: the authored rubric is satisfiable by correct work (and only by it)`, () => {
      const { content, links } = solveFromRubric(t.rubric, SOLUTION_EXTRAS[t.id] ?? {});
      const checks = runChecks(t.rubric, { ...content, links });
      expect(checks.filter((c) => !c.passed).map((c) => `${c.id}: ${c.detail}`), `${t.id} solution`).toEqual([]);
    });

    test(`${t.id}: a wrong-but-plausible answer to the verifiable parts is rejected`, () => {
      const independent = t.rubric.checks.filter((c) => c.independent);
      test.skip(independent.length === 0, "reviewer-only task: no independent checks");
      const { content, links } = solveFromRubric(t.rubric, SOLUTION_EXTRAS[t.id] ?? {});
      // break every verifiable answer: wrong select/number/mapping
      const broken = JSON.parse(JSON.stringify(content)) as Record<string, Record<string, unknown>>;
      for (const c of independent) {
        if (c.kind === "ratio_consistent") (broken as Record<string, unknown>)[c.path] = JSON.stringify({ correct: 19, total: 20, reported: 0.5 });
        if (c.kind === "equals" || c.kind === "numeric_close" || c.kind === "cases") {
          const [stage, field] = c.path.split(".");
          if (!broken[stage]) continue;
          broken[stage][field] = c.kind === "cases" ? {} : c.kind === "numeric_close" ? 987654 : "wrong";
        }
      }
      const res = runChecks(t.rubric, { ...broken, links });
      const failedIndependent = res.filter((r) => r.independent && !r.passed);
      expect(failedIndependent.length, t.id).toBeGreaterThan(0);
      const d = decide({ rubric: t.rubric, submitterId: "u", checks: res, aiProposal: Object.fromEntries(t.rubric.judged.map((j) => [j.id, 1])) });
      expect(d.outcome).not.toBe("accepted");
    });
  }

  test("the public rubric reveals criteria but no expected values or paths", () => {
    for (const s of sims) {
      const pub = JSON.stringify(publicRubric(s.rubric));
      expect(pub).not.toContain("expected");
      expect(pub).not.toContain("assertions");
      expect(pub).not.toContain('"path"');
    }
  });

  test("reviewer-only tasks exist and declare no independent check, so a model score can never accept them", () => {
    const reviewerOnly = [...sims, ...projects].filter((t) => !t.rubric.checks.some((c) => c.independent));
    expect(reviewerOnly.map((t) => t.id)).toEqual(expect.arrayContaining(["ai-feature-specification", "ai-feature-spec-project"]));
  });

  test("assessments load, expose no keys publicly and are passable only with the right answers", () => {
    expect(loadAssessments().length).toBeGreaterThanOrEqual(2);
    for (const a of loadAssessments()) {
      const pub = JSON.stringify(publicAssessment(a));
      expect(pub).not.toContain('"correct"');
      expect(scoreAssessment(a, {}).passed).toBe(false);
      const perfect = Object.fromEntries(a.items.map((i) => [i.id, i.type === "numeric" ? i.correct : i.type === "short" ? i.accepted[0] : i.correct]));
      expect(scoreAssessment(a, perfect).passed, a.id).toBe(true);
    }
    expect(getAssessment("ai-rag-pipelines-check")).toBeTruthy();
  });

  test("task lookup returns null for unknown ids and never path-traverses", () => {
    expect(taskFor("simulation", "../../package")).toBeNull();
    expect(taskFor("project", "nope")).toBeNull();
    expect(taskFor("simulation", "ai-rag-pipeline-build")?.skills).toEqual(["ai.rag-pipeline-design"]);
  });
});
