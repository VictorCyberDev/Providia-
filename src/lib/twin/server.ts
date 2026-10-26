import { courseProgress, resumeTarget } from "@/domain/learn/progress";
import type { Course } from "@/domain/learn/course";
import type { NbaEnrollment } from "@/domain/launch/nba";
import { DEMO_TODAY } from "@/data";
import { FRAMEWORKS } from "@/domain/career/registry";
import type { TodayTeaser, TwinEventKind, TwinEventRow, TwinLearningItem } from "@/domain/twin";
import { adminDb } from "@/lib/collector/db";
import { careerDeps, type CareerDeps } from "@/lib/career/deps";
import { summarizeCareerState } from "@/lib/career/state";
import { mentionsInterview } from "@/lib/intel/next-action";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { learnDeps } from "@/lib/learn/runtime";
import { courseBySlug } from "@/lib/learn/source";
import type { EnrollmentRow, StoredLessonRow } from "@/lib/learn/types";
import { careerOpportunities, skillNames as namesOf, slimOpportunity } from "@/lib/launch/catalogue";
import { loadLaunchData, type LaunchData } from "@/lib/launch/data";
import { liveNewsroom } from "@/lib/today/public";
import type { TwinReady, TwinServerPayload } from "./payload";

/**
 * Server loaders for the Career Twin. SECURITY MODEL (tested in tests/unit/twin-privacy.spec.ts):
 *   - `loadTwinPayload()` takes NO user input. The learner is identified ONLY from the Supabase session cookie (`deps.learner()`), exactly as
 *     the Launch, Learn and Career pages do. There is no id, slug or query parameter that selects whose Twin is built.
 *   - `loadTwinFor(userId, deps)` passes that one id to every reader. Every service-role read it triggers is filtered by that id.
 *   - A signed-out visitor, a build without accounts, or a failed read yields a payload with NO personal fields. A failed read is `error`,
 *     never "no evidence" and never "no goal".
 * The Twin stores nothing and writes nothing.
 */
export interface TwinDeps {
  backendReady(): boolean;
  learner(): Promise<{ id: string } | null>;
  launch(userId: string): Promise<LaunchData>;
  career(userId: string, evidence: LaunchData["evidence"]): Promise<{ change: TwinReady["career"]["change"]; lastSnapshotAt: string | null }>;
  learning(userId: string, enrollments: NbaEnrollment[]): Promise<TwinLearningItem[]>;
  events(userId: string, sinceIso: string): Promise<TwinEventRow[]>;
  todayEdition(): TodayTeaser | null;
  now(): Date;
}

const WINDOW_DAYS = 14;
const MAX_COURSES = 6;
const MAX_EVENT_ROWS = 120;

/* ---------------------------------------------------------------- learning */

export interface LearnReads {
  enrollments(userId: string): Promise<EnrollmentRow[]>;
  lessonRows(userId: string, slug: string, version: string): Promise<StoredLessonRow[]>;
  course(slug: string): Course | undefined;
}

/**
 * Where the learner is in each course, from Learn's own progress rules (courseProgress, resumeTarget). Only the CURRENT version of a course is
 * shown as progress: progress on an older version is never carried onto a newer one. Completion comes from the server-recorded completion row.
 */
export async function learningFor(userId: string, enrollments: NbaEnrollment[], reads: LearnReads): Promise<TwinLearningItem[]> {
  const rows = await reads.enrollments(userId);
  const latest = new Map<string, EnrollmentRow>();
  for (const e of rows) {
    const cur = latest.get(e.slug);
    if (!cur || e.version > cur.version) latest.set(e.slug, e);
  }
  const done = new Set(enrollments.filter((e) => e.completed).map((e) => e.slug));
  const mine = [...latest.values()].sort((a, b) => (b.lastSeenAt ? Date.parse(b.lastSeenAt) : -Infinity) - (a.lastSeenAt ? Date.parse(a.lastSeenAt) : -Infinity) || a.slug.localeCompare(b.slug));
  const out: TwinLearningItem[] = [];
  for (const e of mine) {
    if (out.length >= MAX_COURSES) break;
    const course = reads.course(e.slug);
    if (!course || course.version !== e.version) continue;
    if (done.has(e.slug)) {
      out.push({ slug: e.slug, title: course.title, lessonsPassed: 0, lessonsTotal: 0, minutesRemaining: null, completed: true, resume: null, lastSeenAt: e.lastSeenAt, href: "/app/learn" });
      continue;
    }
    const progress = courseProgress(course, await reads.lessonRows(userId, e.slug, e.version));
    const resume = resumeTarget(course, progress, e.lastLessonId);
    out.push({
      slug: e.slug,
      title: course.title,
      lessonsPassed: progress.lessonsPassed,
      lessonsTotal: progress.lessonsTotal,
      minutesRemaining: progress.minutesRemaining,
      completed: false,
      resume: resume ? { id: resume.id, title: resume.title, href: `/learn/${e.slug}/${resume.id}` } : null,
      lastSeenAt: e.lastSeenAt,
      href: resume ? `/learn/${e.slug}/${resume.id}` : `/app/learn/${e.slug}/assessment`,
    });
  }
  return out;
}

/* ---------------------------------------------------------------- events */

const EVENT_KINDS: ReadonlySet<string> = new Set<TwinEventKind>(["evidence_recorded", "lesson_passed", "course_completed", "course_started", "interview_completed"]);

export function rowsFrom(data: Array<Record<string, unknown>> | null): TwinEventRow[] {
  return (data ?? []).flatMap((r) => {
    const at = typeof r.occurred_at === "string" ? r.occurred_at : null;
    if (!at || !Number.isFinite(Date.parse(at)) || typeof r.kind !== "string" || !EVENT_KINDS.has(r.kind) || typeof r.ref !== "string") return [];
    return [{ kind: r.kind as TwinEventKind, at, ref: r.ref, detail: typeof r.detail === "string" ? r.detail : null }];
  });
}

async function eventsFor(userId: string, sinceIso: string): Promise<TwinEventRow[]> {
  const { data, error } = await adminDb().from("twin_events").select("kind, occurred_at, ref, detail").eq("user_id", userId).gte("occurred_at", sinceIso).order("occurred_at", { ascending: false }).limit(MAX_EVENT_ROWS);
  if (error) throw new Error(`events read failed: ${error.message}`);
  return rowsFrom(data);
}

/* ---------------------------------------------------------------- Today teaser */

export function todayTeaser(): TodayTeaser | null {
  try {
    const e = liveNewsroom(DEMO_TODAY).edition;
    return { date: e.date, noNews: e.noNews, counts: { newlyVerified: e.counts.newlyVerified, changed: e.counts.changed, closingSoon: e.counts.closingSoon, open: e.counts.open } };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- production wiring */

export function twinDeps(): TwinDeps {
  return {
    backendReady: learnBackendReady,
    learner: currentLearner,
    launch: loadLaunchData,
    async career(userId, evidence) {
      // The career module's own summary (its delta and last snapshot time). Its evidence read is answered from the one we already made,
      // and only for this same learner, so the ledger is read once.
      const base = careerDeps();
      const deps: CareerDeps = {
        ...base,
        evidence: async (id) => {
          if (id !== userId) throw new Error("twin: evidence requested for a different learner");
          return evidence;
        },
      };
      const s = await summarizeCareerState(userId, deps);
      return { change: s.lastDelta ? { summary: s.lastDelta.summary, changedAt: s.lastDelta.changedAt, first: s.lastDelta.first } : null, lastSnapshotAt: s.lastSnapshotAt };
    },
    learning: (userId, enrollments) => learningFor(userId, enrollments, { enrollments: (id) => learnDeps().store.enrollments(id), lessonRows: (id, slug, version) => learnDeps().store.lessonRows(id, slug, version), course: courseBySlug }),
    events: eventsFor,
    todayEdition: todayTeaser,
    now: () => new Date(),
  };
}

/** Public catalogue data (not personal): career-launch opportunities, slimmed for the browser, and which of them mention an interview. */
function catalogueFacts(): Pick<TwinReady, "careerOpportunities" | "interviewIn"> {
  const careers = careerOpportunities();
  const interviewIn: Record<string, boolean> = {};
  for (const c of careers) {
    try {
      interviewIn[c.o.id] = mentionsInterview(c.o);
    } catch {
      interviewIn[c.o.id] = false;
    }
  }
  return { careerOpportunities: careers.map((c) => slimOpportunity(c.o)), interviewIn };
}

/** Everything about ONE learner. `userId` must come from an authenticated session (see the security model above). */
export async function loadTwinFor(userId: string, deps: TwinDeps): Promise<TwinReady> {
  const launch = await deps.launch(userId);
  const sinceIso = new Date(deps.now().getTime() - WINDOW_DAYS * 86_400_000).toISOString();
  const [career, learning, rows] = await Promise.all([deps.career(userId, launch.evidence), deps.learning(userId, launch.enrollments), deps.events(userId, sinceIso)]);
  const ids = new Set<string>([...launch.evidence.map((e) => e.skill), ...(launch.diagnosis?.requirements.map((r) => r.skill) ?? []), ...rows.filter((r) => r.kind === "evidence_recorded").map((r) => r.ref)]);
  const knownSkills = new Set(FRAMEWORKS.flatMap((f) => f.skills.map((s) => s.id)));
  const courseTitles: Record<string, string> = {};
  for (const r of rows) if (r.kind !== "evidence_recorded" && r.kind !== "interview_completed") courseTitles[r.ref] = courseBySlug(r.ref)?.title ?? r.ref;
  for (const l of learning) courseTitles[l.slug] = l.title;
  return {
    account: "ready",
    goal: launch.goal,
    diagnosis: launch.diagnosis,
    evidence: launch.evidence,
    catalog: launch.catalog,
    enrollments: launch.enrollments,
    interviews: launch.interviews,
    profile: launch.profile,
    career,
    learning,
    courseTitles,
    rows,
    skillNames: namesOf([...ids].filter((s) => knownSkills.has(s))),
    ...catalogueFacts(),
    todayEdition: deps.todayEdition(),
  };
}

/**
 * The Twin payload for the signed-in learner, for server components. Never throws: a failed read is `error`.
 * Takes no arguments on purpose: there is no way to ask for someone else's Twin.
 */
export async function loadTwinPayload(deps: TwinDeps = twinDeps()): Promise<TwinServerPayload> {
  if (!deps.backendReady()) return { account: "offline", todayEdition: deps.todayEdition() };
  try {
    const learner = await deps.learner();
    if (!learner) return { account: "signed-out", todayEdition: deps.todayEdition() };
    return await loadTwinFor(learner.id, deps);
  } catch (e) {
    console.error("twin load failed", e instanceof Error ? e.message : "unknown error");
    return { account: "error", todayEdition: deps.todayEdition() };
  }
}
