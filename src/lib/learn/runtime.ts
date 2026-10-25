import { randomBytes } from "node:crypto";
import { withCareerRecompute } from "@/lib/career/recompute";
import { ledgerRecorder } from "./career-hook";
import { isProjectAccepted } from "./project-status";
import type { LearnDeps } from "./service";
import { supabaseStore } from "./store-supabase";
import { LearnError } from "./types";

/** The production wiring: service-role store, the career ledger, the Mastery project seam and a CSPRNG seed. Server only. */
export function learnDeps(): LearnDeps {
  return { store: supabaseStore(), evidence: withCareerRecompute(ledgerRecorder), projectAccepted: isProjectAccepted, newSeed: () => randomBytes(16).toString("hex") };
}

const STATUS: Record<LearnError["code"], number> = {
  "rate-limited": 429,
  "unknown-lesson": 404,
  "bad-answers": 400,
  "bad-name": 400,
  "version-drift": 409,
  "stale-attempt": 409,
  "attempt-not-open": 409,
  "attempt-not-found": 404,
  "not-complete": 409,
  conflict: 409,
  unavailable: 503,
};

/** JSON error body for a LearnError, or a generic 500 that leaks nothing. */
export function errorResponse(e: unknown): Response {
  if (e instanceof LearnError) return Response.json({ error: e.code, message: e.message }, { status: STATUS[e.code], headers: e.code === "rate-limited" ? { "Retry-After": "300" } : undefined });
  return Response.json({ error: "unavailable", message: "Something went wrong on our side. Your progress is safe; try again." }, { status: 500 });
}
