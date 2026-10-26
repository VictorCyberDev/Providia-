import { z } from "zod";
import { MODES } from "@/domain/lecturer/types";
import { getCourse } from "@/lib/learn/catalog";
import { groqProvider } from "@/lib/lecturer/provider";
import { supabaseQuota } from "@/lib/lecturer/quota";
import { createRateLimiter } from "@/lib/lecturer/ratelimit";
import { checkCheckpoint, runLecturer } from "@/lib/lecturer/service";
import { defaultState } from "@/lib/lecturer/state";
import { planFromRequest } from "@/lib/plan-server";
import { isCrossSiteMutation } from "@/lib/security/origin";

/**
 * POST /api/learn/lecturer: the AI Lecturer.
 *   action "ask" (default): one teaching turn -> { mode, message, hints?, quiz?, followUps?, plan:{reasons}, degraded }
 *   action "check": deterministic check of a formative lesson checkpoint (no AI, records nothing).
 * Signed-in only. Burst rate limit, then the plan-gated daily AI allowance (ai_usage). When AI is unavailable or
 * the allowance is used up the answer is still returned, deterministically from the lesson, with degraded: true.
 * This route cannot write evidence, completion, assessment results, project validation or certificates.
 */
export const dynamic = "force-dynamic";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const body = z.object({
  action: z.enum(["ask", "check"]).default("ask"),
  courseSlug: id,
  lessonId: id,
  mode: z.enum([...MODES, "auto"]).default("auto"),
  message: z.string().max(2000).default(""),
  surface: z.enum(["lesson", "assessment", "project"]).default("lesson"),
  goalRoleId: id.nullish(),
  hintLevel: z.number().int().min(1).max(3).optional(),
  checkpointAttempts: z.array(z.object({ index: z.number().int().min(0).max(30), selected: z.number().int().min(0).max(3) })).max(12).default([]),
  checkpointAnswer: z.object({ index: z.number().int().min(0).max(30), selected: z.number().int().min(0).max(3) }).optional(),
});

const limiter = createRateLimiter(8, 60_000);

export async function POST(request: Request) {
  if (isCrossSiteMutation(request)) return json(403, { reason: "cross-site" });
  const raw = await request.text();
  if (raw.length > 20_000) return json(413, { reason: "too-large" });
  let parsed: z.infer<typeof body>;
  try {
    const r = body.safeParse(JSON.parse(raw));
    if (!r.success) return json(400, { reason: "bad-request" });
    parsed = r.data;
  } catch {
    return json(400, { reason: "bad-request" });
  }

  const who = await planFromRequest(request);
  if (!who.signedIn || !who.userId || !who.token) return json(401, { reason: "signed-out" });
  if (!limiter.allow(who.userId)) return json(429, { reason: "slow-down" });

  if (parsed.action === "check") {
    const course = getCourse(parsed.courseSlug);
    if (!course || !parsed.checkpointAnswer) return json(parsed.checkpointAnswer ? 404 : 400, { reason: parsed.checkpointAnswer ? "not-found" : "bad-request" });
    // Not available while a graded attempt is live or on the assessment surface.
    const attempt = await defaultState.attemptStatus(who.userId, parsed.courseSlug).catch(() => ({ live: true, known: false }));
    if (attempt.live || parsed.surface === "assessment") return json(403, { reason: "assessment-integrity" });
    const r = checkCheckpoint(course, parsed.lessonId, parsed.checkpointAnswer.index, parsed.checkpointAnswer.selected);
    return r ? json(200, r) : json(404, { reason: "not-found" });
  }

  const result = await runLecturer(
    { provider: groqProvider(), quota: supabaseQuota, state: defaultState, getCourse, log: (e) => console.info(JSON.stringify(e)) },
    { userId: who.userId, token: who.token, plus: who.plus || who.admin, courseSlug: parsed.courseSlug, lessonId: parsed.lessonId, mode: parsed.mode, message: parsed.message, surface: parsed.surface, goalRoleId: parsed.goalRoleId, checkpointAttempts: parsed.checkpointAttempts, hintLevel: parsed.hintLevel, signal: request.signal },
  );
  return json(result.status, result.body);
}
