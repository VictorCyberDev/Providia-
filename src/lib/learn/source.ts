import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateAnyCourse, type AnyCourse } from "@/domain/learn/course";
import { loadCourses, summarize, type CourseSummary } from "./catalog";

/**
 * The learner-facing view of the curriculum. The authored courses come from catalog.ts (versioned JSON in content/courses).
 * Setting LEARN_FIXTURE_DIR (tests only; never set in production) additionally loads schema-valid courses from that directory,
 * so end-to-end tests do not depend on which real courses have been written. Invalid files are skipped, never partly rendered.
 * Server only: importing this from a client component would ship the curriculum to the browser.
 */
let fixtureCache: { dir: string; courses: AnyCourse[] } | null = null;

function fixtureCourses(): AnyCourse[] {
  const dir = process.env.LEARN_FIXTURE_DIR;
  if (!dir) return [];
  if (fixtureCache?.dir === dir) return fixtureCache.courses;
  const abs = dir.startsWith("/") ? dir : join(process.cwd(), dir);
  const out: AnyCourse[] = [];
  if (existsSync(abs)) {
    for (const f of readdirSync(abs).filter((x) => x.endsWith(".json"))) {
      try {
        const r = validateAnyCourse(JSON.parse(readFileSync(join(abs, f), "utf8")));
        if (r.success && f === `${r.data.slug}.json`) out.push(r.data);
      } catch {
        /* skip unreadable fixture */
      }
    }
  }
  fixtureCache = { dir, courses: out };
  return out;
}

export function allCourses(): AnyCourse[] {
  const real = loadCourses();
  const extra = fixtureCourses().filter((f) => !real.some((c) => c.slug === f.slug));
  return extra.length ? [...real, ...extra].sort((a, b) => a.slug.localeCompare(b.slug)) : real;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Look a course up by slug. A slug that is not a plain slug never reaches the file system or the list. */
export const courseBySlug = (slug: string): AnyCourse | undefined => (SLUG.test(slug) ? allCourses().find((c) => c.slug === slug) : undefined);

export const allSummaries = (): CourseSummary[] => allCourses().map(summarize);
