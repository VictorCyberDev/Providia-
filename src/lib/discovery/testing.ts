import type { Opportunity } from "@/data/types";
import type { CareerFramework } from "@/domain/career/types";
import type { CourseInput, DiscoverySource } from "./entities";

/** Synthetic fixtures for tests of the pure builders. Never used at runtime and never published. */
export const TEST_TODAY = "2026-10-20";

/** A synthetic course with `n` lessons in modules of three, for tests of lesson entities and sitemap pagination. */
export function courseWithLessons(slug: string, n: number, over: Partial<CourseInput> = {}): CourseInput {
  return {
    slug, version: "1.0.0", title: `Course ${slug}`, summary: `Summary of ${slug}.`, school: "ai", cluster: "retrieval", level: "beginner", estimatedHours: 4, moduleCount: Math.ceil(n / 3), lessonCount: n,
    skills: [{ skill: "ai.rag-pipelines", upTo: "practised" }, { skill: "ai.embeddings", upTo: "learning" }], roles: ["ai-engineer"], lastReviewed: "2026-09-20", fingerprint: `fp-${slug}`,
    lessons: Array.from({ length: n }, (_, i) => ({ id: `lesson-${i + 1}`, title: `Lesson ${i + 1} of ${slug}`, minutes: 10 + i, moduleTitle: `Module ${Math.floor(i / 3) + 1}`, moduleIndex: Math.floor(i / 3), indexInCourse: i, fingerprint: `lf-${slug}-${i}` })),
    ...over,
  };
}

export function opp(partial: Partial<Opportunity> & { id: string }): Opportunity {
  return {
    slug: partial.id,
    title: `Title ${partial.id}`,
    shortTitle: `Short ${partial.id}`,
    summary: `Summary of ${partial.id}.`,
    provider: "Test Foundation",
    trust: "verified",
    country: "NG",
    continent: "africa",
    levels: ["undergraduate"],
    fields: ["any"],
    funding: "partial",
    amountText: "",
    deadline: "2026-12-01",
    badges: [],
    eligibility: { countries: "any" },
    requirements: [],
    officialUrl: `https://example.org/${partial.id}`,
    lastVerified: "2026-10-15",
    scamSignals: [],
    ...partial,
  } as Opportunity;
}

export const FRAMEWORK: CareerFramework = {
  info: { vertical: "ai", version: "1.0.0", basis: "Authored by Providia from public role descriptions.", reviewedOn: "2026-09-01" },
  competencies: [{ id: "ai.retrieval", name: "Retrieval", summary: "Finding and grounding information for models." }],
  skills: [
    { id: "ai.rag-pipelines", name: "RAG pipelines", summary: "Build retrieval-augmented generation pipelines.", competency: "ai.retrieval", prerequisites: ["ai.embeddings"], related: ["ai.embeddings"] },
    { id: "ai.embeddings", name: "Embeddings", summary: "Represent text as vectors.", competency: "ai.retrieval", prerequisites: [], related: [] },
  ],
  roles: [{ id: "ai-engineer", name: "AI Engineer", family: "engineering", summary: "Builds applications on top of models.", requirements: [{ skill: "ai.rag-pipelines", importance: "core", target: "practised", why: "Grounds answers." }] }],
};

export function testSource(overrides: Partial<DiscoverySource> = {}): DiscoverySource {
  return {
    today: TEST_TODAY,
    opportunities: [
      opp({ id: "alpha-2026", deadline: "2026-10-30", lastVerified: "2026-10-18", domain: { providerId: "p1", providerSlug: "test-foundation", programmeId: "prog-alpha", programmeSlug: "alpha", cycleId: "c1", cycleKey: "2026", kind: "scholarship", legacySlug: "alpha-2026" } }),
      opp({ id: "alpha-2025", deadline: "2025-10-30", lastVerified: "2025-10-01", domain: { providerId: "p1", providerSlug: "test-foundation", programmeId: "prog-alpha", programmeSlug: "alpha", cycleId: "c0", cycleKey: "2025", kind: "scholarship", legacySlug: "alpha-2025" } }),
      opp({
        id: "beta-2026", deadline: "2026-12-15", lastVerified: "2026-10-19", provider: "Other Trust",
        verification: { deadline: { status: "changed", checkedAt: "2026-10-19", method: "recheck", source: "https://example.org/beta-2026", evidence: "The deadline moved." }, officialSource: { status: "confirmed", checkedAt: "2026-10-19", method: "recheck" }, applicationPortal: { status: "unchecked" }, funding: { status: "unchecked" }, eligibility: { status: "unchecked" }, provider: { status: "unchecked" } },
      }),
      opp({ id: "scam-1", trust: "warning", scamSignals: ["asks-payment"], provider: "Scam Org" }),
    ],
    guides: [{ slug: "how-to-apply", title: "How to apply", description: "A guide.", updated: "2026-09-29", readMinutes: 5, topics: [], sections: [], faqs: [] }],
    frameworks: [FRAMEWORK],
    courses: [
      { slug: "rag-basics", version: "1.0.0", title: "RAG basics", summary: "Learn RAG.", school: "ai", cluster: "retrieval", level: "beginner", estimatedHours: 6, moduleCount: 3, lessonCount: 9, skills: [{ skill: "ai.rag-pipelines", upTo: "practised" }, { skill: "ai.embeddings", upTo: "learning" }], roles: ["ai-engineer"], lastReviewed: "2026-09-20" },
      { slug: "rag-advanced", version: "1.0.0", title: "RAG advanced", summary: "More RAG.", school: "ai", cluster: "retrieval", level: "intermediate", estimatedHours: 8, moduleCount: 4, lessonCount: 12, skills: [{ skill: "ai.rag-pipelines", upTo: "assessed" }], roles: ["ai-engineer"], lastReviewed: "2026-09-25", prerequisites: ["rag-basics"] },
    ],
    paths: [{ id: "ai-engineer-path", title: "AI engineer path", summary: "Courses in order.", school: "ai", roles: ["ai-engineer"], steps: [{ course: "rag-basics" }, { course: "rag-advanced", optional: true }], skillsGained: ["ai.rag-pipelines"] }],
    ...overrides,
  };
}
