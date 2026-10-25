import type { EvidenceKind } from "../career/types";
import type { ChangeItem, TwinApplication, TwinEventRow, TwinInput, TwinNotice } from "./types";

/**
 * "What changed recently" (M17), derived ONLY from recorded timestamps: the evidence ledger, learning progress, interview sessions, the
 * career snapshot delta, application dates and the retention lifecycle's notices. It never compares two values and infers a change,
 * and it says nothing when nothing was recorded in the window. A future timestamp has not happened yet, so it is ignored.
 */
export const DEFAULT_WINDOW_DAYS = 14;
const MAX_ITEMS = 8;
const CLOCK_SKEW_MS = 5 * 60_000;
const DAY = 86_400_000;

const EVIDENCE_TEXT: Record<EvidenceKind, (skill: string) => string> = {
  self_declared: (s) => `You declared ${s}. That is your own claim, not proof.`,
  lesson_completed: (s) => `Lessons completed for ${s}.`,
  exercise_completed: (s) => `Practice completed for ${s}.`,
  assessment_passed: (s) => `You passed an assessment covering ${s}.`,
  project_accepted: (s) => `A project was accepted as evidence of ${s}.`,
  simulation_passed: (s) => `A work simulation was passed for ${s}.`,
  external_validated: (s) => `${s} was validated by an external reviewer.`,
};

const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

function applicationItems(apps: TwinApplication[]): ChangeItem[] {
  const out: ChangeItem[] = [];
  for (const a of apps) {
    if (a.createdAt) out.push({ id: `app-start:${a.id}:${a.createdAt}`, at: a.createdAt, text: `You started an application for ${a.title}.`, module: "applications", href: a.href });
    if (a.submittedAt) out.push({ id: `app-submit:${a.id}:${a.submittedAt}`, at: a.submittedAt, text: `You marked ${a.title} as submitted.`, module: "applications", href: a.href });
  }
  return out;
}

function noticeItems(notices: TwinNotice[]): ChangeItem[] {
  // Only the retention lifecycle's own signals (deadline and listing changes); match and nudge notices are suggestions, not changes.
  return notices.filter((n) => n.kind === "deadline" || n.kind === "system").map((n) => ({ id: `notice:${n.id}`, at: n.at, text: n.title, module: "funding" as const, href: n.href ?? null }));
}

function rowItems(rows: TwinEventRow[], skillName: (s: string) => string, courseTitle: (s: string) => string, inWindow: (at: string) => boolean): ChangeItem[] {
  const out: ChangeItem[] = [];
  const lessons = new Map<string, { n: number; latest: string }>();
  for (const r of rows) {
    if (!inWindow(r.at)) continue;
    switch (r.kind) {
      case "evidence_recorded": {
        const text = EVIDENCE_TEXT[r.detail as EvidenceKind];
        if (!text) break; // an unknown kind is not described
        out.push({ id: `ev:${r.ref}:${r.detail}:${r.at}`, at: r.at, text: text(skillName(r.ref)), module: r.detail === "project_accepted" || r.detail === "simulation_passed" ? "mastery" : "career", href: "/app/proof" });
        break;
      }
      case "lesson_passed": {
        const cur = lessons.get(r.ref);
        lessons.set(r.ref, { n: (cur?.n ?? 0) + 1, latest: cur && Date.parse(cur.latest) > Date.parse(r.at) ? cur.latest : r.at });
        break;
      }
      case "course_completed":
        out.push({ id: `course-done:${r.ref}:${r.at}`, at: r.at, text: `You completed ${courseTitle(r.ref)}.`, module: "learn", href: "/app/learn" });
        break;
      case "course_started":
        out.push({ id: `course-start:${r.ref}:${r.at}`, at: r.at, text: `You started ${courseTitle(r.ref)}.`, module: "learn", href: "/app/learn" });
        break;
      case "interview_completed":
        out.push({ id: `interview:${r.ref}:${r.at}`, at: r.at, text: "You finished a practice interview. Practice shows coverage, it is not skill evidence.", module: "interviews", href: "/app/launch/interviews" });
        break;
    }
  }
  for (const [slug, v] of lessons) out.push({ id: `lessons:${slug}:${v.latest}`, at: v.latest, text: `You passed ${v.n} ${v.n === 1 ? "lesson" : "lessons"} in ${courseTitle(slug)}.`, module: "learn", href: "/app/learn" });
  return out;
}

export function deriveChanges(input: Pick<TwinInput, "now" | "windowDays" | "rows" | "notices" | "applications" | "career" | "skillNames" | "courseTitles">): { windowDays: number; since: string; items: ChangeItem[] } {
  const now = ms(input.now) ?? 0;
  const windowDays = input.windowDays && input.windowDays > 0 ? input.windowDays : DEFAULT_WINDOW_DAYS;
  const sinceMs = now - windowDays * DAY;
  const inWindow = (at: string) => {
    const t = ms(at);
    return t !== null && t >= sinceMs && t <= now + CLOCK_SKEW_MS;
  };
  const skillName = (s: string) => input.skillNames[s] ?? s;
  const courseTitle = (s: string) => input.courseTitles?.[s] ?? s;

  const items: ChangeItem[] = [...rowItems(input.rows, skillName, courseTitle, inWindow), ...applicationItems(input.applications), ...noticeItems(input.notices)];
  const change = input.career?.change;
  // The career module's own delta. A first snapshot has nothing to compare with, so it is not a "change".
  if (change && !change.first && change.changedAt && change.summary.length) items.push({ id: `career:${change.changedAt}`, at: change.changedAt, text: change.summary.join(" "), module: "career", href: "/app/career" });

  const seen = new Set<string>();
  const kept = items
    .filter((i) => inWindow(i.at))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id))
    .filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .slice(0, MAX_ITEMS);
  return { windowDays, since: new Date(sinceMs).toISOString(), items: kept };
}
