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
 *   path         /learn/paths/<path-id>
 *   guide        /guides/<slug>
 */
export const PATH_PREFIX = {
  programme: "/opportunities/",
  provider: "/providers/",
  career: "/careers/",
  skill: "/skills/",
  competency: "/skills/competencies/",
  course: "/learn/",
  path: "/learn/paths/",
  guide: "/guides/",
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
