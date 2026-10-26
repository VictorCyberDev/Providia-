import { adminDb } from "@/lib/collector/db";

/**
 * Has this learner had their project for (course, version) ACCEPTED? Project review is owned by the Mastery workstream; Learn only
 * reads the answer. The agreed seam is a view the Mastery migrations (0055-0059) or the orchestrator create:
 *
 *   public.learn_accepted_projects (user_id uuid, course_slug text, course_version text)   -- one row per accepted project
 *
 * See docs/integration/learn.md. Until that view exists the function returns false (feature detection), which keeps a
 * project-required course incomplete: the honest answer is "no accepted project yet". Any other failure THROWS, so callers can
 * treat it as "could not be determined" rather than as a "no".
 */
const MISSING_RELATION = new Set(["42P01", "PGRST205", "PGRST200"]);

export async function isProjectAccepted(userId: string, slug: string, version: string): Promise<boolean> {
  const { data, error } = await adminDb().from("learn_accepted_projects").select("user_id").eq("user_id", userId).eq("course_slug", slug).eq("course_version", version).limit(1);
  if (error) {
    if (MISSING_RELATION.has(error.code ?? "")) return false;
    throw new Error("project status unavailable");
  }
  return (data ?? []).length > 0;
}
