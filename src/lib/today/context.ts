import { sanitizeContext, type TodayContext } from "@/domain/today/personal";
import type { State } from "@/lib/store";

/**
 * Projects a person's own app state onto the Today context allowlist. Respects the account's "Personalise matches" switch exactly
 * as the matching code does (src/lib/intel/profile.ts): with it off, only the country and level are used and no field of study or
 * goal enters. Sensitive profile data (CGPA, date of birth, phone, institution, guardian, exam results, documents) is never read.
 * `sanitizeContext` then drops anything not on the allowlist, so a future change here cannot widen what the compiler sees.
 */
export function contextFromState(state: Partial<State> | null | undefined, learning: { enrolled: string[]; completed: string[] } = { enrolled: [], completed: [] }): TodayContext {
  const s = state ?? {};
  const personalise = s.consents?.personalise?.on === true;
  const apps = s.applications ?? [];
  const lifecycleStage = apps.some((a) => a.status === "in-progress" || a.status === "submitted") ? "applying" : learning.enrolled.length ? "learning" : (s.saved?.length ?? 0) > 0 ? "exploring" : "unknown";
  return sanitizeContext({
    country: s.profile?.country || null,
    level: s.profile?.level || null,
    fields: personalise ? s.profile?.fields ?? [] : [],
    goals: personalise ? s.profile?.goals ?? [] : [],
    careerGoalRoleId: null,
    lifecycleStage,
    savedIds: s.saved ?? [],
    trackedIds: apps.filter((a) => a.status !== "decision").map((a) => a.oppId),
    enrolledCourseSlugs: learning.enrolled,
    completedCourseSlugs: learning.completed,
  });
}
