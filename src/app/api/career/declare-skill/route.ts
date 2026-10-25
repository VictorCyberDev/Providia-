import { handleDeclareSkill } from "@/lib/career/api";
import { careerApiDeps } from "@/lib/career/runtime";

/**
 * POST /api/career/declare-skill {skill}
 * The learner claims a skill (migration 0045 declare_skill). A claim reaches "Claimed" and nothing higher: it never counts as an assessment or as
 * accepted work. The response says what would verify it. Works as JSON or a form post.
 */
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleDeclareSkill(request, careerApiDeps());
