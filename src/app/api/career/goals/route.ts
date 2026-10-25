import { handleGoalsGet, handleGoalsWrite } from "@/lib/career/api";
import { careerApiDeps } from "@/lib/career/runtime";

/**
 * Career goals. A learner has several active goals and exactly one primary.
 *   GET    list the learner's active goals
 *   POST   {roleId, seniority?, geography?, horizonMonths?, workStyle?, constraints?, makePrimary?}  choose or edit a role as a goal
 *          (also {action:"make_primary"|"archive", goalId} so plain HTML forms can use POST)
 *   PATCH  {goalId, ...fields, makePrimary?} change one goal; or {action:"make_primary"|"archive", goalId}
 * Bodies are validated strictly (unknown keys are rejected). Writes run as the signed-in learner (RLS); another learner's goal id is a 404.
 * Works as JSON or as a form post (303 back to the page).
 */
export const dynamic = "force-dynamic";

export const GET = (request: Request) => handleGoalsGet(request, careerApiDeps());
export const POST = (request: Request) => handleGoalsWrite(request, careerApiDeps(), "POST");
export const PATCH = (request: Request) => handleGoalsWrite(request, careerApiDeps(), "PATCH");
