import type { Opportunity } from "@/data/types";
import { getOpportunities } from "@/data";
import { FRAMEWORKS } from "@/domain/career/registry";
import type { CourseOffer } from "@/domain/career/types";
import { toCareerOpportunity, type CareerOpportunity } from "@/domain/launch/opportunity";
import { parseCareerBlock } from "@/domain/launch/requirements";
import { loadCourses } from "@/lib/learn/catalog";

/**
 * Career opportunities are the ordinary opportunity catalogue (editorial files plus verified collected listings, built into
 * src/data/opportunities.ts), filtered to the career-launch kinds. There is no separate career listing store: the same records, the same
 * verification and the same Application OS. Records without a career block still appear, with every career fact unknown.
 */
const skillIds = (): ReadonlySet<string> => new Set(FRAMEWORKS.flatMap((f) => f.skills.map((s) => s.id)));

export function careerOpportunities(source: Opportunity[] = getOpportunities()): CareerOpportunity[] {
  const known = skillIds();
  return source.flatMap((o) => {
    const c = toCareerOpportunity(o, { knownSkills: known });
    return c ? [c] : [];
  });
}

/**
 * What the browser needs to match and plan, without the editorial article or source list. The career block is replaced by its validated
 * form (skill ids checked against the registry, malformed fields turned into unknown), so the client never re-trusts raw record data.
 */
export function slimOpportunity(o: Opportunity): Opportunity {
  const rest: Opportunity = { ...o, sources: [] };
  delete rest.article;
  delete rest.career;
  const parsed = parseCareerBlock(o.career, { knownSkills: skillIds() });
  return parsed.present ? { ...rest, career: parsed.value } : rest;
}

/** Published courses as the career domain's CourseOffer (what each can establish and whether it has an assessment, project or simulation). */
export function courseOffers(): CourseOffer[] {
  return loadCourses().map((c) => ({
    slug: c.slug,
    title: c.title,
    published: true,
    skills: c.skills.map((s) => ({ skill: s.skill, upTo: s.upTo })),
    hasAssessment: c.assessment.items.length > 0,
    hasProject: Boolean(c.project),
    hasSimulation: Boolean(c.simulation),
  }));
}

export const skillNames = (ids: Iterable<string>): Record<string, string> => {
  const all = new Map(FRAMEWORKS.flatMap((f) => f.skills.map((s) => [s.id, s.name] as const)));
  const out: Record<string, string> = {};
  for (const id of ids) out[id] = all.get(id) ?? id;
  return out;
};
