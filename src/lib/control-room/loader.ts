import { buildBilling, BILLING_DEF } from "./sections/billing";
import { buildCareer, CAREER_DEF } from "./sections/career";
import { buildDiscovery, DISCOVERY_DEF, type SitemapCounts } from "./sections/discovery";
import { buildGrowth, GROWTH_DEF } from "./sections/growth";
import { buildLearning, LEARNING_DEF } from "./sections/learning";
import { buildMastery, MASTERY_DEF } from "./sections/mastery";
import { buildOpportunity, OPPORTUNITY_DEF } from "./sections/opportunity";
import { buildPlatform, PLATFORM_DEF } from "./sections/platform";
import { buildVerification, VERIFICATION_DEF } from "./sections/verification";
import type { CourseQualityInput } from "./course-quality";
import { parseSqlSection, unavailableSection, type SectionView, type SqlSection } from "./model";

/**
 * Section registry and the isolating loader. Each section is loaded independently:
 *  - its own database read model (one SQL function) with a hard timeout;
 *  - any failure (RPC error, timeout, malformed response, builder bug) becomes `unavailable: <reason>` for THAT section only.
 * The caller supplies the I/O (`ReadModelClient`, content loaders) so the isolation rules are testable without a database.
 */
export const SECTION_IDS = ["opportunity", "verification", "billing", "learning", "career", "mastery", "growth", "discovery", "platform"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export const SECTION_DEFS: Record<SectionId, { id: string; title: string; summary: string }> = {
  opportunity: OPPORTUNITY_DEF,
  verification: VERIFICATION_DEF,
  billing: BILLING_DEF,
  learning: LEARNING_DEF,
  career: CAREER_DEF,
  mastery: MASTERY_DEF,
  growth: GROWTH_DEF,
  discovery: DISCOVERY_DEF,
  platform: PLATFORM_DEF,
};

export const isSectionId = (v: string): v is SectionId => (SECTION_IDS as readonly string[]).includes(v);

/** The database function behind each section. */
export const SECTION_FUNCTION: Record<SectionId, string> = {
  opportunity: "control_room_opportunity",
  verification: "control_room_verification",
  billing: "control_room_billing",
  learning: "control_room_learning",
  career: "control_room_career",
  mastery: "control_room_mastery",
  growth: "control_room_growth",
  discovery: "control_room_discovery",
  platform: "control_room_platform",
};

export const DEFAULT_TIMEOUT_MS = 8_000;

export interface ReadModelClient {
  /** Calls the named public.control_room_* function with no arguments and returns its jsonb result, or throws. */
  read(fn: string, signal: AbortSignal): Promise<unknown>;
}

export interface LoaderDeps {
  client: ReadModelClient;
  now?: () => Date;
  timeoutMs?: number;
  loadCourseQuality?: () => CourseQualityInput;
  loadSitemapCounts?: () => SitemapCounts;
}

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 200) || "unknown failure";

/** Resolves with the function's section or rejects on error or after `timeoutMs`, whether or not the client honours the abort signal. */
export async function readSection(client: ReadModelClient, fn: string, timeoutMs: number): Promise<SqlSection> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new Error(`timed out after ${timeoutMs < 1000 ? `${timeoutMs} ms` : `${Math.round(timeoutMs / 1000)} s`}`));
    }, timeoutMs);
  });
  try {
    const raw = await Promise.race([client.read(fn, ctl.signal), timeout]);
    return parseSqlSection(raw);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const guarded = <T>(fn: (() => T) | undefined, what: string): T | { error: string } => {
  if (!fn) return { error: `${what} loader is not configured` };
  try {
    return fn();
  } catch (e) {
    return { error: reasonOf(e) };
  }
};

export async function loadSection(id: SectionId, deps: LoaderDeps): Promise<SectionView> {
  const def = SECTION_DEFS[id];
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const nowIso = (deps.now?.() ?? new Date()).toISOString();
  try {
    // Sections that combine the database with deployed content keep working when only one half fails.
    if (id === "learning" || id === "discovery") {
      let raw: SqlSection | null = null;
      let sqlError: string | null = null;
      try {
        raw = await readSection(deps.client, SECTION_FUNCTION[id], timeoutMs);
      } catch (e) {
        sqlError = reasonOf(e);
      }
      if (id === "learning") return buildLearning(raw, sqlError, guarded(deps.loadCourseQuality, "course quality"), nowIso);
      return buildDiscovery(raw, sqlError, guarded(deps.loadSitemapCounts, "sitemap"), nowIso);
    }
    const raw = await readSection(deps.client, SECTION_FUNCTION[id], timeoutMs);
    switch (id) {
      case "opportunity": return buildOpportunity(raw);
      case "verification": return buildVerification(raw);
      case "billing": return buildBilling(raw);
      case "career": return buildCareer(raw);
      case "mastery": return buildMastery(raw);
      case "growth": return buildGrowth(raw);
      case "platform": return buildPlatform(raw);
    }
  } catch (e) {
    return unavailableSection(def, reasonOf(e));
  }
}

/** Loads every section concurrently. One failing or slow section never rejects or delays the others beyond its own timeout. */
export async function loadAllSections(deps: LoaderDeps): Promise<SectionView[]> {
  return Promise.all(SECTION_IDS.map((id) => loadSection(id, deps)));
}
