import { DEMO_TODAY, getOpportunities } from "@/data";
import { SITE_URL } from "@/lib/config";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { loadCourses, loadPaths } from "@/lib/learn/catalog";
import type { WidgetDeps } from "./data";
import type { EmbedContext } from "./handler";
import { databaseKeys, noKeys } from "./keys";
import { RateLimiter } from "./ratelimit";

/**
 * Server wiring for the embed routes (M24): the real public catalogues, the database-backed key directory (or none when Supabase is not
 * configured), and one in-memory limiter per server instance. Nothing here is reachable from a client component.
 */
const limiter = new RateLimiter();
const keys = SUPABASE_ON && process.env.SUPABASE_SECRET_KEY ? databaseKeys() : noKeys;

export function loadDeps(): WidgetDeps {
  let paths: WidgetDeps["paths"] = [];
  let courses: WidgetDeps["courses"] = [];
  try {
    paths = loadPaths();
    courses = loadCourses().map((c) => ({ slug: c.slug, title: c.title, estimatedHours: c.estimatedHours }));
  } catch {
    // content/ unreadable in this runtime: the roadmap widget then lists nothing rather than something partial
  }
  return { opportunities: getOpportunities(), today: DEMO_TODAY, paths, courses };
}

export const embedContext: EmbedContext = { deps: loadDeps, siteUrl: SITE_URL, keys, limiter };
