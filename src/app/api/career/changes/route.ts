import { handleChanges } from "@/lib/career/api";
import { careerApiDeps } from "@/lib/career/runtime";

/**
 * GET /api/career/changes
 * What changed since last time for the primary goal (label, coverage, skills that moved, next best action) and the stored timeline.
 * Derived from the learner's own career_snapshots (RLS: own rows).
 */
export const dynamic = "force-dynamic";

export const GET = (request: Request) => handleChanges(request, careerApiDeps());
