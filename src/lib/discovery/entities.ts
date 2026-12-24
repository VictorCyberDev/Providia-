import type { Opportunity, VerifiedField, FieldCheck } from "@/data/types";
import type { Guide } from "@/content/guides";
import type { CareerFramework } from "@/domain/career/types";
import { SITE_URL } from "@/lib/config";
import { currentProgrammeOpportunities, programmeIdOf, programmeSlugOf } from "@/lib/search/taxonomy";
import { liveSwitch, type EntityType, type LiveSwitch } from "./flags";
import { canonicalPathFor, entityId, KEY_PATTERN, slugify, type HubKey } from "./urls";

export { ENTITY_TYPES, DEFAULT_LIVE, parseLiveEntities, liveSwitch, type EntityType, type LiveSwitch } from "./flags";
export { PATH_PREFIX, canonicalPathFor, entityId, parseEntityId, slugify, KEY_PATTERN } from "./urls";

/**
 * Canonical public entity model (M11/M26). One record shape for every public thing a machine may want to identify:
 * stable id, stable canonical URL, title, summary, provenance, updated timestamp and typed relationships.
 *
 * Rules enforced here:
 *  - `updatedAt` is a date the source actually recorded. It is never "today" and never invented; unknown is `null`.
 *  - Relationships only point at entities that are live in this index, so a link never leads to a 404 page.
 *  - Listings that are unverified or flagged as a scam warning are never published on any machine surface.
 *  - Nothing here states accreditation, ratings, outcomes, provider relationships, scholarships won or credentials.
 */

export interface ProvenanceSource {
  url: string;
  role: "official" | "reference";
  label?: string;
  checkedAt?: string;
}

export interface Provenance {
  /** How the information came to be on Providia. */
  basis: "official_source_review" | "authored_framework" | "authored_curriculum" | "editorial" | "derived";
  /** One plain sentence stating the basis. */
  statement: string;
  sources: ProvenanceSource[];
  /** Per-field verification trail, for opportunities (status and date only). */
  verification?: Array<{ field: VerifiedField; status: FieldCheck["status"]; checkedAt?: string; method?: FieldCheck["method"] }>;
}

export interface EntityRef {
  type: EntityType;
  id: string;
  key: string;
  title: string;
  url: string;
}

export interface Relationship {
  rel: string;
  target: EntityRef;
  /** Small typed facts about the relationship, such as a role's target level for a skill. */
  attributes?: Record<string, string | number | boolean>;
}

export interface DiscoveryEntity {
  /** Stable, never reused: `<type>:<key>`. */
  id: string;
  type: EntityType;
  key: string;
  canonicalPath: string;
  canonicalUrl: string;
  /** True when a page lives at canonicalUrl for this entity alone. Cycles and changes share their programme's page. */
  hasOwnPage: boolean;
  /**
   * True when that page asks to be indexed. False for a page that renders but is deliberately noindex (the thin-page rule
   * of docs/GRAPH_PAGES.md, or a no-news edition). Sitemaps, feeds and IndexNow list only indexable entities; the API
   * still serves the record because its page exists.
   */
  indexable: boolean;
  title: string;
  summary: string;
  /** ISO date or timestamp the source recorded, else null. */
  updatedAt: string | null;
  /** What `updatedAt` measures, so a machine can judge freshness. */
  updatedBasis: string;
  provenance: Provenance;
  relationships: Relationship[];
  attributes: Record<string, unknown>;
}

export interface CourseInput {
  slug: string;
  version: string;
  title: string;
  summary: string;
  school: string;
  cluster: string;
  level: string;
  estimatedHours: number;
  moduleCount: number;
  lessonCount: number;
  skills: Array<{ skill: string; upTo: string }>;
  roles: string[];
  lastReviewed: string;
  prerequisites?: string[];
  /** Thin lesson projection (no bodies): enough to know which lesson pages exist. Omitted = no lesson entities for this course. */
  lessons?: LessonInput[];
  /** Opaque fingerprint of the whole authored course; changes whenever its content changes. */
  fingerprint?: string;
}

export interface LessonInput { id: string; title: string; minutes: number; moduleTitle: string; moduleIndex: number; indexInCourse: number; /** Opaque fingerprint of the lesson content. */ fingerprint?: string }

export interface NewsroomInput { slug: string; franchise: string; title: string; summary: string; updatedOn: string | null; editionDate: string | null }
export interface EditionInput { date: string; noNews: boolean | null; itemCount: number | null }
export interface HubInput { key: HubKey; title: string; summary: string; updatedAt: string | null; updatedBasis: string; indexable: boolean; attributes?: Record<string, unknown> }
/** What a graph page does for an entity: "ok" renders and is indexable, "noindex" renders but asks not to be indexed, "missing" answers 404. */
export type PageVerdict = "ok" | "noindex" | "missing";

export interface PathInput {
  id: string;
  title: string;
  summary: string;
  school: string;
  roles: string[];
  steps: Array<{ course: string; optional?: boolean; milestone?: string }>;
  skillsGained: string[];
}

export interface DiscoverySource {
  today: string;
  opportunities: Opportunity[];
  guides: Guide[];
  frameworks: CareerFramework[];
  courses: CourseInput[];
  paths: PathInput[];
  /** Newsroom items, editions and hub pages come from the async loaders (database or live compile); absent in the synchronous index. */
  newsroom?: NewsroomInput[];
  editions?: EditionInput[];
  hubs?: HubInput[];
  /** Page verdicts by entity id for the types whose pages apply a thin-page rule. "missing" drops the entity; "noindex" keeps it non-indexable. */
  pageVerdicts?: Record<string, PageVerdict>;
}

export interface EntityIndex {
  entities: DiscoveryEntity[];
  byId: Map<string, DiscoveryEntity>;
  byType: (type: EntityType) => DiscoveryEntity[];
  siteUrl: string;
  today: string;
}

const VERIFIED_FIELD_LABEL: Record<VerifiedField, string> = {
  officialSource: "official source",
  applicationPortal: "application portal",
  deadline: "deadline",
  funding: "funding",
  eligibility: "eligibility",
  provider: "provider",
};

const isoDate = (value: string | undefined | null) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value : null);
const maxDate = (values: Array<string | null | undefined>) => values.filter((v): v is string => Boolean(v)).sort().pop() ?? null;
const cycleStatus = (o: Opportunity, today: string): "open" | "upcoming" | "closed" => (o.deadline < today ? "closed" : o.opens && o.opens > today ? "upcoming" : "open");
const safeKey = (key: string) => KEY_PATTERN.test(key);

function opportunityProvenance(o: Opportunity): Provenance {
  const sources: ProvenanceSource[] = [{ url: o.officialUrl, role: "official", label: "Official page", checkedAt: isoDate(o.verification?.officialSource?.checkedAt) ?? isoDate(o.lastVerified) ?? undefined }];
  for (const url of o.sources ?? []) if (url !== o.officialUrl) sources.push({ url, role: "reference" });
  const fields = o.verification ? (Object.keys(o.verification) as VerifiedField[]).sort() : [];
  return {
    basis: "official_source_review",
    statement: "Recorded from the organiser's official page. Each field below shows whether it was confirmed, changed, unconfirmed or not yet checked.",
    sources,
    verification: fields.map((field) => ({ field, status: o.verification![field].status, checkedAt: o.verification![field].checkedAt, method: o.verification![field].method })),
  };
}

/** Pure: source data in, canonical entities out. `isLive` drops whole types and every relationship that would point at them. */
export function buildEntityIndex(source: DiscoverySource, options: { isLive?: LiveSwitch; siteUrl?: string } = {}): EntityIndex {
  const siteUrl = (options.siteUrl ?? SITE_URL).replace(/\/$/, "");
  const isLive = options.isLive ?? liveSwitch();
  const { today } = source;
  const entities: DiscoveryEntity[] = [];
  const draft = new Map<string, DiscoveryEntity>();

  const ref = (e: DiscoveryEntity): EntityRef => ({ type: e.type, id: e.id, key: e.key, title: e.title, url: e.canonicalUrl });
  const make = (e: Omit<DiscoveryEntity, "id" | "canonicalUrl" | "relationships" | "indexable"> & { relationships?: Relationship[]; indexable?: boolean }): DiscoveryEntity | null => {
    if (!isLive({ type: e.type }) || !safeKey(e.key)) return null;
    const id = entityId(e.type, e.key);
    if (draft.has(id)) return null;
    const verdict = source.pageVerdicts?.[id];
    if (verdict === "missing") return null; // its page answers 404, so no machine surface may mention it
    const full: DiscoveryEntity = { ...e, indexable: e.indexable !== false && verdict !== "noindex", id, canonicalUrl: `${siteUrl}${e.canonicalPath}`, relationships: [] };
    draft.set(id, full);
    entities.push(full);
    return full;
  };
  // Relationships are wired after every entity exists, so we can drop anything pointing at a missing or non-live target.
  const links: Array<[string, string, string, Relationship["attributes"]?]> = [];
  const link = (from: string, rel: string, to: string, attributes?: Relationship["attributes"]) => links.push([from, rel, to, attributes]);

  // ---- opportunities, programmes, providers, change records
  const allCycles = source.opportunities.filter((o) => safeKey(o.id) && safeKey(programmeSlugOf(o)));
  const publicCycles = allCycles.filter((o) => o.trust === "verified");
  const currentByProgramme = new Map(currentProgrammeOpportunities(publicCycles, today).map((o) => [programmeIdOf(o), o]));
  const cyclesByProgramme = new Map<string, Opportunity[]>();
  for (const o of publicCycles) cyclesByProgramme.set(programmeIdOf(o), [...(cyclesByProgramme.get(programmeIdOf(o)) ?? []), o]);
  const providerOf = (o: Opportunity) => ({ slug: o.domain?.providerSlug ?? slugify(o.provider), name: o.provider });

  for (const [programmeId, current] of [...currentByProgramme.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const slug = programmeSlugOf(current);
    const cycles = (cyclesByProgramme.get(programmeId) ?? []).sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id));
    const programme = make({
      type: "programme",
      key: slug,
      canonicalPath: canonicalPathFor("programme", slug),
      hasOwnPage: true,
      title: current.shortTitle || current.title,
      summary: current.summary,
      updatedAt: isoDate(current.lastVerified),
      updatedBasis: "date the current cycle was last checked against the official page",
      provenance: opportunityProvenance(current),
      attributes: {
        kind: current.domain?.kind ?? current.type ?? "other",
        organiser: current.provider,
        programmeId,
        cycleCount: cycles.length,
        currentCycle: { id: current.id, status: cycleStatus(current, today), opens: current.opens ?? null, deadline: current.deadline },
      },
    });
    if (programme) {
      link(programme.id, "currentCycle", entityId("opportunity", current.id));
      for (const cycle of cycles) link(programme.id, "cycle", entityId("opportunity", cycle.id));
      if (safeKey(providerOf(current).slug)) link(programme.id, "provider", entityId("provider", providerOf(current).slug));
    }

    for (const cycle of cycles) {
      const opp = make({
        type: "opportunity",
        key: cycle.id,
        canonicalPath: canonicalPathFor("opportunity", cycle.id, slug),
        hasOwnPage: false,
        title: cycle.title,
        summary: cycle.summary,
        updatedAt: isoDate(cycle.lastVerified),
        updatedBasis: "date this cycle was last checked against the official page",
        provenance: opportunityProvenance(cycle),
        attributes: {
          kind: cycle.domain?.kind ?? cycle.type ?? "other",
          cycleKey: cycle.domain?.cycleKey ?? null,
          status: cycleStatus(cycle, today),
          trust: cycle.trust,
          opens: cycle.opens ?? null,
          deadline: cycle.deadline,
          deadlineNote: cycle.deadlineNote ?? null,
          funding: cycle.funding,
          amountText: cycle.amountText || null,
          country: cycle.country === "XX" ? null : cycle.country,
          levels: cycle.levels,
          fields: cycle.fields,
          organiser: cycle.provider,
          officialUrl: cycle.officialUrl,
        },
      });
      if (opp) {
        link(opp.id, "programme", entityId("programme", slug));
        if (safeKey(providerOf(cycle).slug)) link(opp.id, "provider", entityId("provider", providerOf(cycle).slug));
      }
      for (const field of Object.keys(cycle.verification ?? {}).sort() as VerifiedField[]) {
        const check = cycle.verification![field];
        const when = isoDate(check.checkedAt);
        if (check.status !== "changed" || !when) continue;
        const change = make({
          type: "change",
          key: `${cycle.id}.${field}.${when}`,
          canonicalPath: canonicalPathFor("change", cycle.id, slug),
          hasOwnPage: false,
          title: `${cycle.shortTitle || cycle.title}: ${VERIFIED_FIELD_LABEL[field]} changed`,
          summary: check.evidence?.trim() || `The ${VERIFIED_FIELD_LABEL[field]} for this listing changed on its official page and was re-checked on ${when}. Open the listing for the current details.`,
          updatedAt: when,
          updatedBasis: "date the change was recorded",
          provenance: {
            basis: "official_source_review",
            statement: "A re-check against the official page found this field different from what Providia had recorded.",
            sources: [{ url: check.source ?? cycle.officialUrl, role: "official", checkedAt: when }],
          },
          attributes: { field, method: check.method ?? null, cycleId: cycle.id },
        });
        if (change) {
          link(change.id, "subject", entityId("programme", slug));
          link(change.id, "cycle", entityId("opportunity", cycle.id));
        }
      }
    }
  }

  // Keep organiser URLs resolvable for correction and verification, but only verified programmes
  // contribute public relationships or make an organiser profile indexable.
  const providers = new Map<string, Opportunity[]>();
  for (const o of allCycles.filter((item) => item.trust !== "warning")) {
    const p = providerOf(o);
    if (safeKey(p.slug)) providers.set(p.slug, [...(providers.get(p.slug) ?? []), o]);
  }
  for (const [slug, knownOpps] of [...providers.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const verifiedOpps = publicCycles.filter((o) => providerOf(o).slug === slug);
    const first = verifiedOpps[0] ?? knownOpps[0];
    const name = first.provider || "Unknown organiser";
    const programmeCount = new Set(verifiedOpps.map(programmeIdOf)).size;
    const knownProgrammeCount = new Set(knownOpps.map(programmeIdOf)).size;
    const summary = programmeCount >= 2
      ? `${name} has ${programmeCount} verified programmes listed on Providia, with official sources and current status information.`
      : programmeCount === 1
        ? `${name} has one verified programme listed on Providia. This organiser profile remains outside search until there is enough distinct verified inventory to be independently useful.`
        : `${name} is an organiser identified in Providia’s opportunity records. No programme from this organiser has passed Providia’s strict publication checks yet; this page remains available for source review and corrections.`;
    const provider = make({
      type: "provider",
      key: slug,
      canonicalPath: canonicalPathFor("provider", slug),
      hasOwnPage: true,
      title: name,
      summary,
      updatedAt: verifiedOpps.length ? maxDate(verifiedOpps.map((o) => isoDate(o.lastVerified))) : null,
      updatedBasis: "latest date a strictly verified programme from this organiser was checked against its official page",
      indexable: programmeCount >= 2 && isLive({ type: "programme" }),
      provenance: {
        basis: "derived",
        statement: programmeCount
          ? "Organiser identity and public programme links are based on strictly verified official opportunity records. Providia does not imply endorsement."
          : "Organiser identity is retained for correction and verification. No unverified programme is published from this profile.",
        sources: [...new Map(verifiedOpps.map((o) => [o.officialUrl, { url: o.officialUrl, role: "official" as const, label: "Official page" }])).values()].slice(0, 20),
      },
      attributes: { programmeCount, knownProgrammeCount },
    });
    if (provider) for (const programmeId of [...new Set(verifiedOpps.map(programmeIdOf))].sort()) {
      const current = currentByProgramme.get(programmeId);
      if (current) link(provider.id, "programme", entityId("programme", programmeSlugOf(current)));
    }
  }

  // ---- guides
  for (const guide of [...source.guides].sort((a, b) => a.slug.localeCompare(b.slug))) {
    make({
      type: "guide",
      key: guide.slug,
      canonicalPath: canonicalPathFor("guide", guide.slug),
      hasOwnPage: true,
      title: guide.title,
      summary: guide.description,
      updatedAt: isoDate(guide.updated),
      updatedBasis: "date the guide was last revised by Providia",
      provenance: { basis: "editorial", statement: "Written by Providia. Facts that change each year point to the live listings or the official page.", sources: [] },
      attributes: { readMinutes: guide.readMinutes, topics: guide.topics },
    });
  }

  // ---- career framework: competencies, skills, roles
  const skillsTaught = new Map<string, CourseInput[]>();
  for (const course of source.courses) for (const s of course.skills) skillsTaught.set(s.skill, [...(skillsTaught.get(s.skill) ?? []), course]);
  const rolesRequiring = new Map<string, Array<{ role: string; importance: string; target: string }>>();

  for (const framework of source.frameworks) {
    const provenance: Provenance = {
      basis: "authored_framework",
      statement: `${framework.info.basis} It is an authored framework, not labour-market data, and it says nothing about hiring or pay.`,
      sources: [],
    };
    const reviewed = isoDate(framework.info.reviewedOn);
    for (const c of framework.competencies) {
      make({
        type: "competency", key: c.id, canonicalPath: canonicalPathFor("competency", c.id), hasOwnPage: true, title: c.name, summary: c.summary,
        updatedAt: reviewed, updatedBasis: "date the framework was last reviewed", provenance, attributes: { vertical: framework.info.vertical, frameworkVersion: framework.info.version },
      });
    }
    for (const s of framework.skills) {
      const skill = make({
        type: "skill", key: s.id, canonicalPath: canonicalPathFor("skill", s.id), hasOwnPage: true, title: s.name, summary: s.summary,
        updatedAt: reviewed, updatedBasis: "date the framework was last reviewed", provenance, attributes: { vertical: framework.info.vertical, frameworkVersion: framework.info.version },
      });
      if (skill) {
        link(skill.id, "competency", entityId("competency", s.competency));
        for (const p of [...s.prerequisites].sort()) link(skill.id, "prerequisite", entityId("skill", p));
        for (const r of [...s.related].sort()) link(skill.id, "related", entityId("skill", r));
        for (const c of (skillsTaught.get(s.id) ?? []).sort((a, b) => a.slug.localeCompare(b.slug))) link(skill.id, "taughtBy", entityId("course", c.slug), { upTo: c.skills.find((x) => x.skill === s.id)!.upTo });
      }
    }
    for (const r of framework.roles) {
      const role = make({
        type: "career", key: r.id, canonicalPath: canonicalPathFor("career", r.id), hasOwnPage: true, title: r.name, summary: r.summary,
        updatedAt: reviewed, updatedBasis: "date the framework was last reviewed", provenance,
        attributes: { vertical: framework.info.vertical, family: r.family, frameworkVersion: framework.info.version, requirementCount: r.requirements.length },
      });
      if (role) {
        for (const q of [...r.requirements].sort((a, b) => a.skill.localeCompare(b.skill))) {
          link(role.id, "requiresSkill", entityId("skill", q.skill), { importance: q.importance, target: q.target });
          rolesRequiring.set(q.skill, [...(rolesRequiring.get(q.skill) ?? []), { role: r.id, importance: q.importance, target: q.target }]);
        }
      }
    }
  }
  for (const [skill, roles] of rolesRequiring) for (const r of roles.sort((a, b) => a.role.localeCompare(b.role))) link(entityId("skill", skill), "neededBy", entityId("career", r.role), { importance: r.importance, target: r.target });

  // ---- courses and learning paths (authored curriculum only; unauthored matrix entries are not entities)
  const pathsByCourse = new Map<string, string[]>();
  for (const p of source.paths) for (const s of p.steps) pathsByCourse.set(s.course, [...(pathsByCourse.get(s.course) ?? []), p.id]);
  for (const c of [...source.courses].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const course = make({
      type: "course", key: c.slug, canonicalPath: canonicalPathFor("course", c.slug), hasOwnPage: true, title: c.title, summary: c.summary,
      updatedAt: isoDate(c.lastReviewed), updatedBasis: "date the course content was last reviewed by Providia",
      provenance: { basis: "authored_curriculum", statement: "Written by Providia and reviewed against its course audit. Completion is recorded by Providia and is not an external credential.", sources: [] },
      attributes: { version: c.version, school: c.school, cluster: c.cluster, level: c.level, estimatedHours: c.estimatedHours, moduleCount: c.moduleCount, lessonCount: c.lessonCount, ...(c.fingerprint ? { contentFingerprint: c.fingerprint } : {}) },
    });
    if (course) {
      for (const s of [...c.skills].sort((a, b) => a.skill.localeCompare(b.skill))) link(course.id, "teachesSkill", entityId("skill", s.skill), { upTo: s.upTo });
      for (const r of [...c.roles].sort()) link(course.id, "forCareer", entityId("career", r));
      for (const p of [...(c.prerequisites ?? [])].sort()) link(course.id, "prerequisite", entityId("course", p));
      for (const p of [...new Set(pathsByCourse.get(c.slug) ?? [])].sort()) link(course.id, "partOfPath", entityId("path", p));
    }
  }
  // lessons: one entity per lesson page of an authored course. Lesson pages are public and substantive (course gate); a lesson
  // carries no date of its own, so its lastmod is the review date of the course it belongs to, and says so.
  for (const c of [...source.courses].sort((a, b) => a.slug.localeCompare(b.slug))) {
    for (const l of c.lessons ?? []) {
      const key = `${c.slug}.${l.id}`;
      const lesson = make({
        type: "lesson", key, canonicalPath: canonicalPathFor("lesson", key), hasOwnPage: true, title: `${l.title} (${c.title})`,
        summary: `Lesson ${l.indexInCourse + 1} of ${c.lessonCount} in ${c.title}, module ${l.moduleIndex + 1}: ${l.moduleTitle}. About ${l.minutes} minutes.`,
        updatedAt: isoDate(c.lastReviewed), updatedBasis: "date the course this lesson belongs to was last reviewed by Providia (lessons carry no date of their own)",
        provenance: { basis: "authored_curriculum", statement: "Written by Providia as part of a course and reviewed against its course audit. Reading is free; the lesson is not an external credential.", sources: [] },
        attributes: { course: c.slug, lessonId: l.id, title: l.title, module: l.moduleTitle, moduleIndex: l.moduleIndex + 1, position: l.indexInCourse + 1, minutes: l.minutes, ...(l.fingerprint ? { contentFingerprint: l.fingerprint } : {}) },
      });
      if (lesson) link(lesson.id, "course", entityId("course", c.slug), { position: l.indexInCourse + 1 });
    }
  }
  const reviewedBySlug = new Map(source.courses.map((c) => [c.slug, isoDate(c.lastReviewed)]));
  for (const p of [...source.paths].sort((a, b) => a.id.localeCompare(b.id))) {
    const path = make({
      type: "path", key: p.id, canonicalPath: canonicalPathFor("path", p.id), hasOwnPage: true, title: p.title, summary: p.summary,
      updatedAt: maxDate(p.steps.map((s) => reviewedBySlug.get(s.course))), updatedBasis: "latest review date among the published courses this path sequences (null when none is published)",
      provenance: { basis: "authored_curriculum", statement: "An ordered sequence of Providia courses mapped to roles. It describes what the courses teach, not a promise of any job.", sources: [] },
      attributes: { school: p.school, stepCount: p.steps.length, optionalSteps: p.steps.filter((s) => s.optional).length },
    });
    if (path) {
      p.steps.forEach((s, i) => link(path.id, "step", entityId("course", s.course), { position: i + 1, optional: Boolean(s.optional) }));
      for (const r of [...p.roles].sort()) link(path.id, "forCareer", entityId("career", r));
      for (const s of [...p.skillsGained].sort()) link(path.id, "buildsSkill", entityId("skill", s));
    }
  }
  // ---- newsroom items, archived editions and index pages (async sources; absent from the synchronous index)
  for (const n of [...(source.newsroom ?? [])].sort((a, b) => a.slug.localeCompare(b.slug))) {
    make({
      type: "newsroom", key: n.slug, canonicalPath: canonicalPathFor("newsroom", n.slug), hasOwnPage: true, title: n.title, summary: n.summary,
      updatedAt: isoDate(n.updatedOn) ?? isoDate(n.editionDate), updatedBasis: n.updatedOn ? "latest date a fact in the item was checked against its official page" : "date of the edition the item was compiled for (no fact date was recorded)",
      provenance: { basis: "official_source_review", statement: "Compiled by Providia from listings it checked against their official pages. The item names the official pages and the date each fact was recorded.", sources: [] },
      attributes: { franchise: n.franchise, editionDate: n.editionDate },
    });
  }
  for (const e of [...(source.editions ?? [])].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    make({
      type: "edition", key: e.date, canonicalPath: canonicalPathFor("edition", e.date), hasOwnPage: true,
      title: `Providia Today, ${e.date}`,
      summary: e.noNews ? `The ${e.date} edition of Providia Today. Nothing newly checked, changed or closing soon was recorded that day, and the edition says so.` : `The ${e.date} edition of Providia Today: newly checked opportunities, recorded changes and closing deadlines${e.itemCount ? `, ${e.itemCount} ${e.itemCount === 1 ? "item" : "items"}` : ""}.`,
      updatedAt: e.date, updatedBasis: "the day the edition was compiled and stored (a past edition is never rebuilt)",
      provenance: { basis: "official_source_review", statement: "Compiled by Providia on that day from listings it had checked against their official pages.", sources: [] },
      attributes: { noNews: e.noNews, itemCount: e.itemCount },
      // A no-news edition is mostly boilerplate, and today's edition is the /today hub (same content at two URLs); both render but are not offered to search engines.
      indexable: e.noNews !== true && e.date < today,
    });
  }
  for (const h of source.hubs ?? []) {
    make({
      type: "hub", key: h.key, canonicalPath: canonicalPathFor("hub", h.key), hasOwnPage: true, title: h.title, summary: h.summary,
      updatedAt: isoDate(h.updatedAt), updatedBasis: h.updatedBasis,
      provenance: { basis: "derived", statement: "An index page generated from the catalogue it lists.", sources: [] },
      attributes: h.attributes ?? {}, indexable: h.indexable,
    });
  }

  // careers also point at the courses and paths that map to them (inverse of the above, derived, so it cannot drift)
  for (const [from, rel, to] of [...links]) {
    if (rel === "forCareer" && from.startsWith("course:")) link(to, "coursesFor", from);
    if (rel === "forCareer" && from.startsWith("path:")) link(to, "pathsFor", from);
  }

  // ---- wire relationships: only to live, existing targets, no duplicates, stable order
  const seen = new Set<string>();
  for (const [from, rel, to, attributes] of links) {
    const source_ = draft.get(from);
    const target = draft.get(to);
    if (!source_ || !target) continue;
    const dedupe = `${from}|${rel}|${to}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    source_.relationships.push({ rel, target: ref(target), ...(attributes ? { attributes } : {}) });
  }

  const sorted = entities.sort((a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id));
  return { entities: sorted, byId: draft, byType: (type) => sorted.filter((e) => e.type === type), siteUrl, today };
}
