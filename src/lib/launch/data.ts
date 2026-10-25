import { adminDb } from "@/lib/collector/db";
import { loadEvidence } from "@/lib/career/evidence-server";
import { diagnose } from "@/domain/career/diagnosis";
import { FRAMEWORKS } from "@/domain/career/registry";
import type { CourseOffer, Diagnosis, EvidenceRecord } from "@/domain/career/types";
import { mergedFramework, type NbaEnrollment } from "@/domain/launch/nba";
import { emptyFacts, emptyPrefs, type LaunchFacts, type LaunchPrefs } from "@/domain/launch/types";
import type { InterviewState } from "@/domain/launch/interview-progress";
import { courseOffers } from "./catalogue";
import { progressFor } from "./interview-service";
import { launchDeps } from "./runtime";
import { supabaseLaunchStore } from "./supabase-store";

/**
 * Everything the Launch page needs about ONE learner, read on the server from the learner's own rows. A failed read throws: the page then
 * says it could not load, and never substitutes "no evidence" or "no goal", because unknown must not turn into a verdict.
 */
export interface LaunchData {
  goal: { roleId: string; roleName: string } | null;
  diagnosis: Diagnosis | null;
  evidence: EvidenceRecord[];
  catalog: CourseOffer[];
  enrollments: NbaEnrollment[];
  profile: { facts: LaunchFacts; prefs: LaunchPrefs; stated: boolean };
  interviews: InterviewState;
}

export async function loadLaunchData(userId: string): Promise<LaunchData> {
  const db = adminDb();
  const [evidence, goalRow, profile, progress, enrollments] = await Promise.all([
    loadEvidence(userId),
    db.from("career_goals").select("role_id").eq("user_id", userId).eq("is_primary", true).is("archived_at", null).maybeSingle(),
    supabaseLaunchStore(db).getProfile(userId),
    progressFor(launchDeps(), userId),
    loadEnrollments(userId),
  ]);
  if (goalRow.error) throw new Error(`goal read failed: ${goalRow.error.message}`);
  const roleId = (goalRow.data?.role_id as string | undefined) ?? null;
  const role = roleId ? FRAMEWORKS.flatMap((f) => f.roles).find((r) => r.id === roleId) : undefined;
  const goal = role ? { roleId: role.id, roleName: role.name } : null;
  return {
    goal,
    diagnosis: goal ? diagnose(mergedFramework(), goal.roleId, evidence) : null,
    evidence,
    catalog: courseOffers(),
    enrollments,
    profile: { facts: profile?.facts ?? emptyFacts(), prefs: profile?.prefs ?? emptyPrefs(), stated: profile !== null },
    interviews: progress.state,
  };
}

/** The learner's latest enrollment per course with passed lessons out of the version's lessons. Server-recorded progress only. */
async function loadEnrollments(userId: string): Promise<NbaEnrollment[]> {
  const db = adminDb();
  const { data: enr, error } = await db.from("learn_enrollments").select("slug, version, enrolled_at").eq("user_id", userId);
  if (error) throw new Error(`enrollment read failed: ${error.message}`);
  const latest = new Map<string, { slug: string; version: string }>();
  for (const e of enr ?? []) {
    const cur = latest.get(e.slug as string);
    if (!cur || (e.version as string) > cur.version) latest.set(e.slug as string, { slug: e.slug as string, version: e.version as string });
  }
  if (!latest.size) return [];
  const slugs = [...latest.keys()];
  const [versions, progress, done] = await Promise.all([
    db.from("learn_course_versions").select("slug, version, title, lesson_ids").in("slug", slugs),
    db.from("learn_lesson_progress").select("slug, version, passed").eq("user_id", userId).eq("passed", true).in("slug", slugs),
    db.from("learn_course_completions").select("slug, version").eq("user_id", userId).in("slug", slugs),
  ]);
  for (const r of [versions, progress, done]) if (r.error) throw new Error(`learning read failed: ${r.error.message}`);
  return [...latest.values()].map((l) => {
    const v = (versions.data ?? []).find((x) => x.slug === l.slug && x.version === l.version);
    return {
      slug: l.slug,
      title: (v?.title as string | undefined) ?? l.slug,
      lessonsPassed: (progress.data ?? []).filter((p) => p.slug === l.slug && p.version === l.version).length,
      lessonsTotal: ((v?.lesson_ids as string[] | undefined) ?? []).length,
      completed: (done.data ?? []).some((d) => d.slug === l.slug && d.version === l.version),
    };
  });
}
