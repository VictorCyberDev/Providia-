/**
 * Which public entity types are "live", meaning their canonical page exists and is indexable.
 *
 * Sitemaps, feeds, the public API and entity relationships only ever mention live types, so no machine surface lists
 * a URL that would 404 before the workstream that builds that page has shipped.
 *
 * Environment variable DISCOVERY_ENTITIES:
 *   unset / empty      -> DEFAULT_LIVE (only types whose pages already exist)
 *   "all"              -> every type
 *   "course,path"      -> exactly these types
 *   "+course,+path"    -> DEFAULT_LIVE plus these types
 *   "-guide"           -> DEFAULT_LIVE minus these types
 * Unknown tokens are ignored (and reported by `parseLiveEntities().unknown`), never guessed at.
 */
export const ENTITY_TYPES = ["opportunity", "programme", "provider", "career", "skill", "competency", "course", "path", "guide", "change"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/**
 * Types whose canonical URL already resolves today:
 *   programme    /opportunities/<programme-slug>
 *   opportunity  a cycle; its canonical URL is its programme page
 *   change       a change record; its canonical URL is the programme page it concerns
 *   guide        /guides/<slug>
 */
export const DEFAULT_LIVE: readonly EntityType[] = ["opportunity", "programme", "guide", "change"];

const isType = (value: string): value is EntityType => (ENTITY_TYPES as readonly string[]).includes(value);

export function parseLiveEntities(raw: string | undefined | null): { live: Set<EntityType>; unknown: string[] } {
  const tokens = (raw ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  const unknown: string[] = [];
  if (!tokens.length) return { live: new Set(DEFAULT_LIVE), unknown };
  if (tokens.includes("all")) return { live: new Set(ENTITY_TYPES), unknown };
  const relative = tokens.every((t) => t.startsWith("+") || t.startsWith("-"));
  const live = new Set<EntityType>(relative ? DEFAULT_LIVE : []);
  for (const token of tokens) {
    const sign = token.startsWith("-") ? "-" : "+";
    const name = token.replace(/^[+-]/, "");
    if (!isType(name)) {
      unknown.push(token);
      continue;
    }
    if (sign === "-") live.delete(name);
    else live.add(name);
  }
  return { live, unknown };
}

export type LiveSwitch = (entity: { type: EntityType }) => boolean;

export function liveSwitch(raw: string | undefined | null = process.env.DISCOVERY_ENTITIES): LiveSwitch {
  const { live } = parseLiveEntities(raw);
  return (entity) => live.has(entity.type);
}

export const isTypeLive = (type: EntityType, raw: string | undefined | null = process.env.DISCOVERY_ENTITIES) => parseLiveEntities(raw).live.has(type);
