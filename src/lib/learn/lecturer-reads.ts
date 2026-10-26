import { adminDb } from "@/lib/collector/db";
import type { LearnReads } from "@/lib/lecturer/state";

/**
 * The three READS the AI Lecturer is allowed to make against Learn's tables (migrations 0050 and 0052). Select only: this module has no
 * write, and the rows it returns carry no item ids, no item text and no answer choices. It lives with Learn (which owns these tables) and
 * is injected into the lecturer's state port (src/lib/lecturer/state.ts), so the lecturer's own modules never name a Learn table.
 */
export function supabaseLearnReads(): LearnReads {
  return {
    async openAttempts(userId, slug) {
      const { count, error } = await adminDb().from("learn_assessment_attempts").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("slug", slug).eq("status", "open");
      if (error) throw new Error("attempt status unavailable");
      return count ?? 0;
    },
    async passedLessons(userId, slug, version) {
      const { data, error } = await adminDb().from("learn_lesson_progress").select("lesson_id").eq("user_id", userId).eq("slug", slug).eq("version", version).eq("passed", true);
      if (error) throw new Error("progress unavailable");
      return (data ?? []).map((r) => r.lesson_id as string);
    },
    async latestGradedBySkill(userId, slug, version) {
      const db = adminDb();
      const { data: att, error } = await db.from("learn_assessment_attempts").select("id").eq("user_id", userId).eq("slug", slug).eq("version", version).eq("status", "graded").order("submitted_at", { ascending: false }).limit(1);
      if (error) throw new Error("attempts unavailable");
      const id = att?.[0]?.id as string | undefined;
      if (!id) return null;
      const { data: rows, error: e2 } = await db.from("learn_assessment_answers").select("skill, correct").eq("attempt_id", id);
      if (e2) throw new Error("attempts unavailable");
      return (rows ?? []).map((r) => ({ skill: r.skill as string, correct: r.correct === true }));
    },
  };
}
