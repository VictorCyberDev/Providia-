import type { CareerApiDeps } from "../../src/lib/career/api";
import type { CareerContent } from "../../src/lib/career/catalog-server";
import type { CareerDeps } from "../../src/lib/career/deps";
import type { MemoryCareer } from "../../src/lib/career/memory-store";
import type { CareerCourse, ProofTask } from "../../src/lib/career/offers";
import { matchRelated, type OpportunityLike } from "../../src/lib/career/opportunity-link";
import type { LearningPath } from "../../src/domain/learn/path";
import type { Level } from "../../src/domain/career/types";

/** Shared fixtures for the career application tests. The role and skill ids are the real AI & Automation framework. */
export const ROLE = "ai-automation-specialist";

export const course = (slug: string, title: string, skills: Array<[string, Level]>, o: Partial<CareerCourse> = {}): CareerCourse => ({
  slug,
  title,
  published: true,
  skills: skills.map(([skill, upTo]) => ({ skill, upTo })),
  hasAssessment: true,
  hasProject: true,
  hasSimulation: false,
  level: "beginner",
  estimatedHours: 6,
  summary: "A fixture course used only by tests.",
  ...o,
});

export const OFFERS: CareerCourse[] = [
  course("ai-fundamentals", "AI Fundamentals", [["ai.ai-concepts", "assessed"], ["ai.generative-ai-capabilities", "assessed"]]),
  course("prompt-engineering-fundamentals", "Prompt Engineering Fundamentals", [["ai.prompt-design", "assessed"], ["ai.structured-outputs", "assessed"]]),
  course("ai-plus-n8n", "AI + n8n", [["ai.workflow-platform-integration", "demonstrated"], ["ai.automation-workflow-design", "demonstrated"], ["ai.api-and-json-handling", "assessed"]], { hasSimulation: true }),
];

export const PROOF: ProofTask[] = [
  { kind: "simulation", id: "ai-support-triage-workflow", title: "Support triage workflow", summary: "Fixture simulation.", skills: ["ai.automation-workflow-design", "ai.operations-and-support-automation"], upTo: "demonstrated", href: "/app/proof/simulations/ai-support-triage-workflow", effort: "about 60 minutes" },
  { kind: "assessment", id: "ai-llm-evaluation-check", title: "LLM evaluation check", summary: "Fixture assessment.", skills: ["ai.guardrails"], upTo: "assessed", href: "/app/proof/assessments/ai-llm-evaluation-check", effort: "a scored check" },
];

export const PATH: LearningPath = {
  id: "ai-automation",
  title: "AI Automation",
  summary: "A fixture path used only by tests. It moves from fundamentals to prompt design, then to workflow builds and operations automations for real work.",
  school: "ai",
  roles: [ROLE, "applied-ai-business-analyst"],
  steps: [
    { course: "ai-fundamentals" },
    { course: "prompt-engineering-fundamentals" },
    { course: "ai-plus-n8n", milestone: "Run a multi-step workflow with branching and error handling" },
    { course: "ai-email-workflows", optional: true },
    { course: "course-not-published-yet" },
  ],
  skillsGained: ["ai.ai-concepts", "ai.prompt-design", "ai.structured-outputs", "ai.automation-workflow-design", "ai.workflow-platform-integration"],
  proofGenerated: ["A working multi-step workflow with a checked model step"],
};

export const CONTENT: CareerContent = { offers: OFFERS, proof: PROOF, paths: [PATH] };

export const OPPS: OpportunityLike[] = [
  { slug: "open-computing", title: "Open computing fellowship", provider: "P1", fields: ["computing", "science"], type: "fellowship", deadline: "2026-12-01", trust: "verified" },
  { slug: "closed-computing", title: "Closed computing prize", provider: "P2", fields: ["computing"], type: "competition", deadline: "2026-10-01", trust: "verified" },
  { slug: "scam-computing", title: "Flagged listing", provider: "P3", fields: ["computing"], type: "scholarship", deadline: "2026-12-05", trust: "warning" },
  { slug: "any-only", title: "For everyone", provider: "P4", fields: ["any"], type: "scholarship", deadline: "2026-12-10", trust: "verified" },
  { slug: "open-business", title: "Business grant", provider: "P5", fields: ["business"], type: "grant", deadline: "2026-11-15", trust: "unverified" },
  { slug: "open-scholarship", title: "A scholarship", provider: "P6", fields: ["science"], type: "scholarship", deadline: "2026-11-20", trust: "verified" },
];

export function fakeDeps(m: MemoryCareer, content: CareerContent = CONTENT): CareerDeps {
  return { evidence: (u) => m.evidenceOf(u), admin: m.admin, content: () => content, opportunities: (role, today) => matchRelated(role, OPPS, today), today: () => "2026-10-25" };
}

/** Authentication for API tests: the request header `x-test-user` plays the part of the verified session. A missing header is signed out. */
export function fakeApi(m: MemoryCareer, content: CareerContent = CONTENT, opts: { unavailable?: boolean } = {}): CareerApiDeps {
  return {
    career: fakeDeps(m, content),
    async authenticate(request) {
      if (opts.unavailable) return "unavailable";
      const u = request.headers.get("x-test-user");
      return u ? { userId: u, goals: m.forUser(u) } : "signed-out";
    },
  };
}

export const req = (method: string, path: string, user: string | null, body?: unknown, extra: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { method, headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
