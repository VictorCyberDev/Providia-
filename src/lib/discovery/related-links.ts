import type { DiscoveryEntity } from "./entities";

/**
 * Semantic internal links for entity pages. Pages render each group as `<nav aria-label=...><h2>..</h2><ul><li><a href>`
 * so relationships are crawlable as plain HTML, not only visible in JSON-LD. Groups come from the same relationship
 * records as the API, so what a crawler follows and what a machine reads agree. Link text is the target's title.
 */
export interface LinkGroup { rel: string; heading: string; links: Array<{ href: string; text: string }> }

const HEADINGS: Record<string, string> = {
  currentCycle: "Current cycle",
  cycle: "Cycles",
  programme: "Programmes",
  provider: "Organiser",
  subject: "Concerns",
  competency: "Competency",
  prerequisite: "Prerequisites",
  related: "Related skills",
  taughtBy: "Courses that teach this",
  neededBy: "Careers that use this",
  requiresSkill: "Skills this career uses",
  teachesSkill: "Skills taught",
  forCareer: "Careers this supports",
  partOfPath: "Learning paths",
  course: "Course",
  step: "Courses in this path",
  buildsSkill: "Skills built",
  coursesFor: "Courses for this career",
  pathsFor: "Learning paths for this career",
};

const MAX_PER_GROUP = 50;
const ORDER = Object.keys(HEADINGS);

export function relatedLinks(entity: DiscoveryEntity, siteUrl: string): LinkGroup[] {
  const groups = new Map<string, LinkGroup>();
  for (const r of entity.relationships) {
    if (r.rel === "cycle" && entity.type === "programme") continue; // cycles have no page of their own
    if (r.target.type === "opportunity" || r.target.type === "change") continue; // they canonicalise to a programme page
    const group = groups.get(r.rel) ?? { rel: r.rel, heading: HEADINGS[r.rel] ?? r.rel, links: [] };
    const href = r.target.url.startsWith(siteUrl) ? r.target.url.slice(siteUrl.length) || "/" : r.target.url;
    if (group.links.length < MAX_PER_GROUP && href !== entity.canonicalPath && !group.links.some((l) => l.href === href)) group.links.push({ href, text: r.target.title });
    groups.set(r.rel, group);
  }
  return [...groups.values()].filter((g) => g.links.length).sort((a, b) => (ORDER.indexOf(a.rel) + 1 || 99) - (ORDER.indexOf(b.rel) + 1 || 99));
}
