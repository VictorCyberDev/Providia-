import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema, type Course } from "@/domain/learn/course";
import { loadCourses, summarize, type CourseSummary } from "./catalog";

/**
 * The learner-facing view of the curriculum. The authored courses come from catalog.ts (versioned JSON in content/courses).
 * Setting LEARN_FIXTURE_DIR (tests only; never set in production) additionally loads schema-valid courses from that directory,
 * so end-to-end tests do not depend on which real courses have been written. Invalid files are skipped, never partly rendered.
 * Server only: importing this from a client component would ship the curriculum to the browser.
 */
let fixtureCache: { dir: string; courses: Course[] } | null = null;

function fixtureCourses(): Course[] {
  const dir = process.env.LEARN_FIXTURE_DIR;
  if (!dir) return [];
  if (fixtureCache?.dir === dir) return fixtureCache.courses;

  // This escape hatch exists only for local/CI fixtures and can point outside the repository.
  // Opting it out of Turbopack tracing prevents a test-only dynamic path from pulling the whole
  // project into every server bundle. Production curriculum is loaded by catalog.ts from its
  // statically scoped content/courses directory.
  const abs = dir.startsWith("/") ? dir : join(/* turbopackIgnore: true */ process.cwd(), dir);
  const out: Course[] = [];
  if (existsSync(/* turbopackIgnore: true */ abs)) {
    for (const f of readdirSync(/* turbopackIgnore: true */ abs).filter((x) => x.endsWith(".json"))) {
      try {
        const file = join(/* turbopackIgnore: true */ abs, f);
        const r = courseSchema.safeParse(JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8")));
        if (r.success && f === `${r.data.slug}.json`) out.push(r.data);
      } catch {
        /* skip unreadable fixture */
      }
    }
  }
  fixtureCache = { dir, courses: out };
  return out;
}

export function allCourses(): Course[] {
  const real = loadCourses();
  const extra = fixtureCourses().filter((f) => !real.some((c) => c.slug === f.slug));
  return extra.length ? [...real, ...extra].sort((a, b) => a.slug.localeCompare(b.slug)) : real;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Look a course up by slug. A slug that is not a plain slug never reaches the file system or the list. */
export const courseBySlug = (slug: string): Course | undefined => (SLUG.test(slug) ? allCourses().find((c) => c.slug === slug) : undefined);

export const allSummaries = (): CourseSummary[] => allCourses().map(summarize);
