import { handleOverview } from "@/lib/career/api";
import { careerApiDeps } from "@/lib/career/runtime";

/**
 * GET /api/career/overview[?roles=1]
 * The signed-in learner's career picture for their primary goal: readiness (never a hiring probability), skill and evidence maps, gaps by impact
 * with recommendations, the learning path, related opportunities (by field only) and the next best action with its reasons.
 * ?roles=1 adds the role catalogue grouped by school. Private, never cached.
 */
export const dynamic = "force-dynamic";

export const GET = (request: Request) => handleOverview(request, careerApiDeps());
