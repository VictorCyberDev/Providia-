import type { Opportunity } from "@/data/types";
import type { Application, Notice, Routine, State } from "@/lib/store";
import { compileLifecycleNotices, type LifecycleNoticeDraft, type LifecycleSignal } from "./lifecycle";

const DAY_MS = 86_400_000;
const DEADLINE_ROUTINE = /^Deadline in (\d+) days$/i;

function utcDay(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match;
  const value = Date.UTC(Number(y), Number(m) - 1, Number(d));
  return Number.isFinite(value) ? value : null;
}

export function selectedDeadlineDays(routines: Routine[]): number[] {
  const days = new Set<number>();
  for (const routine of routines) {
    if (!routine.on) continue;
    const match = DEADLINE_ROUTINE.exec(routine.if.trim());
    if (!match) continue;
    const value = Number(match[1]);
    if (Number.isInteger(value) && value >= 0 && value <= 60) days.add(value);
  }
  return [...days].sort((a, b) => a - b);
}

function activeApplication(applications: Application[], opportunityId: string): boolean {
  return applications.some((app) => app.oppId === opportunityId && (app.status === "saved" || app.status === "in-progress"));
}

function terminalApplication(applications: Application[], opportunityId: string): boolean {
  return applications.some((app) => app.oppId === opportunityId && (app.status === "submitted" || app.status === "decision"));
}

export interface DeadlineLifecycleState {
  saved: string[];
  applications: Application[];
  routines: Routine[];
}

/**
 * Live M10 deadline slice. It derives only from the current canonical opportunity record and
 * the student's explicit saved/application relationship. Opening and material-change events
 * enter through the generic lifecycle compiler when M3 emits those evidenced signals.
 */
export function deriveDeadlineLifecycleSignals(
  opportunities: Opportunity[],
  state: DeadlineLifecycleState,
  todayIso: string,
): LifecycleSignal[] {
  const today = utcDay(todayIso);
  if (today == null) return [];
  const selectedDays = new Set(selectedDeadlineDays(state.routines));
  if (selectedDays.size === 0) return [];
  const saved = new Set(state.saved);
  const signals: LifecycleSignal[] = [];

  for (const opportunity of opportunities) {
    // Starting an application also saves the opportunity. Once the application is terminal,
    // suppress deadline nudges so that implicit save does not nag a student who already submitted.
    if (terminalApplication(state.applications, opportunity.id)) continue;

    const tracked = activeApplication(state.applications, opportunity.id);
    const isSaved = saved.has(opportunity.id);
    if (!tracked && !isSaved) continue;

    const deadline = utcDay(opportunity.deadline);
    if (deadline == null) continue;
    const days = Math.round((deadline - today) / DAY_MS);
    if (!selectedDays.has(days)) continue;

    const checkedAt = opportunity.verification?.deadline.checkedAt ?? opportunity.lastVerified;
    const cycleIdentity = opportunity.domain?.cycleId ?? opportunity.id;
    signals.push({
      kind: "deadline-near",
      opportunityId: opportunity.id,
      programmeName: opportunity.shortTitle || opportunity.title,
      href: `/app/s/${opportunity.slug}`,
      observedAt: today + 12 * 60 * 60 * 1000,
      evidenceId: `deadline:${cycleIdentity}:${opportunity.deadline}:${checkedAt}`,
      detail: `${days} ${days === 1 ? "day" : "days"} remain until the recorded deadline (${opportunity.deadline}). Check the official page before submitting.`,
      saved: isSaved,
      applicationTracked: tracked,
      warning: opportunity.trust === "warning",
    });
  }

  return signals;
}

export function compileDeadlineLifecycleNotices(
  opportunities: Opportunity[],
  state: DeadlineLifecycleState,
  todayIso: string,
): LifecycleNoticeDraft[] {
  return compileLifecycleNotices(deriveDeadlineLifecycleSignals(opportunities, state, todayIso));
}

/** Max three newly surfaced lifecycle items per app boot. The centre keeps older items available. */
export function planNewLifecycleNotices(drafts: LifecycleNoticeDraft[], existing: Notice[], limit = 3): LifecycleNoticeDraft[] {
  if (limit <= 0) return [];
  const existingIds = new Set(existing.map((notice) => notice.id));
  return drafts.filter((draft) => !existingIds.has(draft.id)).slice(0, limit);
}

export function lifecycleStoreNotice(draft: LifecycleNoticeDraft): Notice {
  const joiner = draft.href.includes("?") ? "&" : "?";
  return {
    id: draft.id,
    at: draft.at,
    kind: draft.kind,
    title: draft.title,
    body: draft.body,
    href: `${draft.href}${joiner}pv_return=lifecycle`,
    read: false,
  };
}

/**
 * M10's channel policy is explicit even though this release only materializes in-app notices.
 * Future email/device transports must consume this result instead of inferring consent themselves.
 */
export function lifecycleChannelEligibility(draft: LifecycleNoticeDraft, state: Pick<State, "consents" | "notifications">) {
  return {
    inApp: true,
    deadlineEmail: draft.kind === "deadline" && state.consents.reminders.on,
    digestEmail: draft.kind !== "deadline" && state.consents.digest.on,
    device: state.notifications.push,
  } as const;
}
