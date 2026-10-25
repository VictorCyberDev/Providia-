import type { EntityType } from "./flags";

/**
 * THE canonical URL scheme for every public entity. Other workstreams build the pages at exactly these paths and import
 * from here rather than re-deriving them.
 *
 *   programme    /opportunities/<programme-slug>      (exists today; evergreen across cycles)
 *   opportunity  /opportunities/<programme-slug>      (a cycle has no page of its own; it canonicalises to its programme)
 *   change       /opportunities/<programme-slug>      (a change record is shown on the programme page)
 *   provider     /providers/<provider-slug>
 *   career       /careers/<role-id>
 *   skill        /skills/<skill-id>                   skill ids are used verbatim, e.g. /skills/ai.rag-pipelines
 *   competency   /skills/competencies/<competency-id>
 *   course       /learn/<course-slug>
 *   lesson       /learn/<course-slug>/<lesson-id>   key is "<course-slug>.<lesson-id>" (slugs and lesson ids never contain a dot)
 *   path         /learn/paths/<path-id>
 *   guide        /guides/<slug>
 *   newsroom     /newsroom/<slug>
 *   edition      /today/<yyyy-mm-dd>                 key is the date
 *   hub          one of HUB_PATHS, keyed by name (an index page; not an entity of the knowledge graph)
 */
export const HUB_PATHS = {
  learn: "/learn",
  "learn-paths": "/learn/paths",
  careers: "/careers",
  skills: "/skills",
  competencies: "/skills/competencies",
  newsroom: "/newsroom",
  today: "/today",
  partners: "/partners",
  "partner-widgets": "/partners/widgets",
} as const;
export type HubKey = keyof typeof HUB_PATHS;
export const isHubKey = (key: string): key is HubKey => Object.prototype.hasOwnProperty.call(HUB_PATHS, key);

export const PATH_PREFIX = {
  programme: "/opportunities/",
  career: "/careers/",
  skill: "/skills/",
  competency: "/skills/competencies/",
  course: "/learn/",
  lesson: "/learn/",
  path: "/learn/paths/",
  guide: "/guides/",
  newsroom: "/newsroom/",
  edition: "/today/",
} as const;

/** A key is a slug or a dotted id. Anything else cannot become a canonical URL. */
export const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

export const entityId = (type: EntityType, key: string) => `${type}:${key}`;

export function parseEntityId(id: string): { type: EntityType; key: string } | null {
  const at = id.indexOf(":");
  if (at < 1) return null;
  const type = id.slice(0, at) as EntityType;
  const key = id.slice(at + 1);
  return KEY_PATTERN.test(key) ? { type, key } : null;
}

/** Path of the page that represents this entity. Cycles and change records point at their programme page. */
export function canonicalPathFor(type: EntityType, key: string, programmeSlug?: string): string {
  if (type === "opportunity" || type === "change") {
    if (!programmeSlug) throw new Error(`${type} needs a programme slug`);
    return `${PATH_PREFIX.programme}${programmeSlug}`;
  }
  if (type === "lesson") {
    const dot = key.indexOf(".");
    if (dot < 1 || dot === key.length - 1) throw new Error("lesson key must be <course>.<lesson>");
    return `${PATH_PREFIX.lesson}${key.slice(0, dot)}/${key.slice(dot + 1)}`;
  }
  if (type === "hub") {
    if (!isHubKey(key)) throw new Error(`unknown hub ${key}`);
    return HUB_PATHS[key];
  }
  if (type === "provider") return `/providers/${key}`;
  return `${PATH_PREFIX[type]}${key}`;
}

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
