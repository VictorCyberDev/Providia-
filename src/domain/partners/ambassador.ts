import { K_MIN } from "@/domain/growth/kanon";

/**
 * Campus ambassadors (M23). Lightweight: apply, an admin decides, the ambassador works through tracked links and sees
 * only their own aggregate outcomes. Mirrors migration 0077 (the database enforces the same graph with a trigger).
 *
 *   applied -> approved | rejected;  approved -> active | paused;  active -> paused;  paused -> active | rejected.  rejected is final.
 */
export const AMBASSADOR_STATUSES = ["applied", "approved", "active", "paused", "rejected"] as const;
export type AmbassadorStatus = (typeof AMBASSADOR_STATUSES)[number];

export const TRANSITIONS: Record<AmbassadorStatus, readonly AmbassadorStatus[]> = {
  applied: ["approved", "rejected"],
  approved: ["active", "paused"],
  active: ["paused"],
  paused: ["active", "rejected"],
  rejected: [],
};
export const canTransition = (from: AmbassadorStatus, to: AmbassadorStatus): boolean => TRANSITIONS[from].includes(to);

/** Who may perform a transition. `self` is the ambassador acting on their own record. Everything else needs an admin. */
export function transitionAllowedFor(from: AmbassadorStatus, to: AmbassadorStatus, actor: "admin" | "self"): boolean {
  if (!canTransition(from, to)) return false;
  if (actor === "admin") return true;
  // An ambassador may start and may pause themselves, but a pause by an admin (or a rejection) is never theirs to undo.
  return (from === "approved" && to === "active") || (from === "active" && to === "paused");
}

/** A count that may be hidden. `count` is null whenever `suppressed` is true. */
export interface Cell {
  count: number | null;
  suppressed: boolean;
}
export const cell = (n: number | null | undefined, k = K_MIN): Cell => (typeof n === "number" && Number.isFinite(n) && n >= k ? { count: n, suppressed: false } : { count: null, suppressed: true });

export interface RawBreakdownRow {
  channel: string;
  campaign: string;
  signups: Cell;
  activated: Cell;
  outcomes: Cell;
}
export interface RawDashboard {
  status: AmbassadorStatus;
  k: number;
  visits: number;
  totals: { signups: Cell; activated: Cell; outcomes: Cell };
  breakdown: RawBreakdownRow[];
}

export interface Dashboard extends Omit<RawDashboard, "k"> {
  k: number;
  note: string;
}

/**
 * Last line of defence before an ambassador sees anything. Every user-derived cell is re-checked against k (the database already
 * did it; this does not trust it), then COMPLEMENTARY suppression is applied: if exactly one cell of a column is hidden while the
 * total and the other cells are visible, the hidden one could be recovered by subtraction, so the smallest visible cell of that
 * column is hidden too. Nothing per person is ever part of the shape.
 */
export function buildDashboard(raw: RawDashboard): Dashboard {
  const k = Math.max(raw.k || K_MIN, K_MIN);
  const re = (c: Cell): Cell => (c.suppressed || c.count === null || c.count < k ? { count: null, suppressed: true } : c);
  const rows = raw.breakdown.map((r) => ({ channel: r.channel, campaign: r.campaign, signups: re(r.signups), activated: re(r.activated), outcomes: re(r.outcomes) }));
  const totals = { signups: re(raw.totals.signups), activated: re(raw.totals.activated), outcomes: re(raw.totals.outcomes) };
  for (const col of ["signups", "activated", "outcomes"] as const) {
    const hidden = rows.filter((r) => r[col].suppressed).length;
    if (hidden === 1 && !totals[col].suppressed) {
      const visible = rows.filter((r) => !r[col].suppressed).sort((a, b) => (a[col].count ?? 0) - (b[col].count ?? 0));
      if (visible[0]) visible[0][col] = { count: null, suppressed: true };
    }
  }
  // A single row equal to the total says nothing new, but a hidden total beside visible rows would not be reachable; keep both consistent.
  for (const col of ["signups", "activated", "outcomes"] as const) {
    if (totals[col].suppressed) for (const r of rows) r[col] = { count: null, suppressed: true };
  }
  return {
    status: raw.status,
    k,
    visits: Math.max(0, Math.floor(raw.visits)),
    totals,
    breakdown: rows,
    note: `Counts under ${k} people are hidden to protect them. You only ever see your own links, in aggregate. Outcomes include only members who chose to share anonymous usage.`,
  };
}

/** Plain keys the dashboard may ever contain. A test asserts the serialised dashboard has nothing outside this set. */
export const DASHBOARD_KEYS = ["status", "k", "visits", "totals", "breakdown", "note"] as const;
