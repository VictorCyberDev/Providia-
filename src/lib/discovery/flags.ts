/**
 * Which public entity types are "live", meaning their canonical page exists, renders and is crawlable.
 *
 * Sitemaps, feeds, the public API and entity relationships only ever mention live types, so no machine surface lists
 * a URL that would 404.
 *
 * Safety rule: a type can only be live when its page is BUILT. `BUILT_PAGE_TYPES` is the registry of types whose
 * canonical route exists in src/app (a unit test checks each route file on disk, and checks that no unbuilt type has a
 * route file, so the registry cannot drift). The environment variable can narrow the set or add built types back, but it
 * can never switch on a type that has no page: such tokens are reported in `unbuilt` and ignored.
 *
 * Environment variable DISCOVERY_ENTITIES:
 *   unset / empty      -> DEFAULT_LIVE (every built type)
 *   "all"              -> every built type (same as the default today)
 *   "course,path"      -> exactly these types
 *   "+course,+path"    -> DEFAULT_LIVE plus these types
 *   "-guide"           -> DEFAULT_LIVE minus these types (an emergency off-switch for one type)
 * Unknown tokens are ignored (and reported by `parseLiveEntities().unknown`), never guessed at.
 */
export const ENTITY_TYPES = ["opportunity", "programme", "provider", "career", "skill", "competency", "course", "lesson", "path", "guide", "change", "newsroom", "edition", "hub"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/**
 * Types whose canonical URL resolves to a real, rendering page, and the route file that serves it (relative to the repo root).
 *   programme    /opportunities/<programme-slug>
 *   opportunity  a cycle; its canonical URL is its programme page (no page of its own, never listed)
 *   change       a change record; its canonical URL is the programme page it concerns (never listed)
 *   guide        /guides/<slug>
 *   course       /learn/<course>
 *   lesson       /learn/<course>/<lesson>
 *   path         /learn/paths/<id>
 *   career       /careers/<role>
 *   skill        /skills/<skill>
 *   competency   /skills/competencies/<id>  (/competencies/<id> is a permanent redirect to it)
 *   newsroom     /newsroom/<slug>
 *   edition      /today/<yyyy-mm-dd>  (archived editions; /today itself is a hub)
 *   hub          index pages: /learn, /learn/paths, /careers, /skills, /newsroom, /today, /partners, /partners/widgets
 * NOT built: provider (/providers/<slug> has no route yet, so providers are never listed anywhere).
 * Not a hub: /skills/competencies answers a permanent redirect to /skills (competencies are listed on the skills index), so it is never listed.
 */
export const BUILT_PAGE_ROUTES: Partial<Record<EntityType, string[]>> = {
  programme: ["src/app/(web)/opportunities/[programme]/page.tsx"],
  opportunity: ["src/app/(web)/opportunities/[programme]/page.tsx"],
  change: ["src/app/(web)/opportunities/[programme]/page.tsx"],
  guide: ["src/app/(web)/guides/[slug]/page.tsx"],
  course: ["src/app/(web)/learn/[slug]/page.tsx"],
  lesson: ["src/app/(web)/learn/[slug]/[lessonId]/page.tsx"],
  path: ["src/app/(web)/learn/paths/[id]/page.tsx"],
  career: ["src/app/(web)/careers/[id]/page.tsx"],
  skill: ["src/app/(web)/skills/[id]/page.tsx"],
  competency: ["src/app/(web)/skills/competencies/[id]/page.tsx"],
  provider: ["src/app/(web)/providers/[slug]/page.tsx"],
  newsroom: ["src/app/(web)/newsroom/[slug]/page.tsx"],
  edition: ["src/app/(web)/today/[date]/page.tsx"],
  hub: [
    "src/app/(web)/learn/(catalogue)/page.tsx", "src/app/(web)/learn/paths/page.tsx", "src/app/(web)/careers/page.tsx", "src/app/(web)/skills/page.tsx",
    "src/app/(web)/newsroom/page.tsx", "src/app/(web)/providers/page.tsx", "src/app/(web)/today/page.tsx", "src/app/(web)/partners/page.tsx", "src/app/(web)/partners/widgets/page.tsx",
  ],
};
export const BUILT_PAGE_TYPES: readonly EntityType[] = ENTITY_TYPES.filter((t) => BUILT_PAGE_ROUTES[t]);
export const DEFAULT_LIVE: readonly EntityType[] = BUILT_PAGE_TYPES;

const isType = (value: string): value is EntityType => (ENTITY_TYPES as readonly string[]).includes(value);

export interface LiveParse { live: Set<EntityType>; unknown: string[]; /** Valid types named by the variable that have no page, so they were not switched on. */ unbuilt: EntityType[] }

export function parseLiveEntities(raw: string | undefined | null): LiveParse {
  const tokens = (raw ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  const unknown: string[] = [];
  const unbuilt: EntityType[] = [];
  if (!tokens.length) return { live: new Set(DEFAULT_LIVE), unknown, unbuilt };
  if (tokens.includes("all")) return { live: new Set(BUILT_PAGE_TYPES), unknown, unbuilt };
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
    else if (BUILT_PAGE_TYPES.includes(name)) live.add(name);
    else unbuilt.push(name);
  }
  return { live, unknown, unbuilt };
}

export type LiveSwitch = (entity: { type: EntityType }) => boolean;

export function liveSwitch(raw: string | undefined | null = process.env.DISCOVERY_ENTITIES): LiveSwitch {
  const { live } = parseLiveEntities(raw);
  return (entity) => live.has(entity.type);
}

/** Pure-builder tests only: every type counts as live, built or not. Never used at runtime. */
export const everyTypeLive: LiveSwitch = () => true;

export const isTypeLive = (type: EntityType, raw: string | undefined | null = process.env.DISCOVERY_ENTITIES) => parseLiveEntities(raw).live.has(type);
