/**
 * Application lifecycle. The stored `AppStatus` (saved | in-progress | submitted | decision) is NOT migrated: it is mapped
 * on read, so every existing application keeps working. Customer-visible labels are simpler than the internal states.
 * "successful" and "unsuccessful" are never inferred; they exist for when a person records an outcome.
 */
export const LIFECYCLE = ["interested", "preparing", "ready", "applied", "result_pending", "successful", "unsuccessful", "withdrawn"] as const;
export type Lifecycle = (typeof LIFECYCLE)[number];

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = {
  interested: "Saved", preparing: "Preparing", ready: "Ready to apply", applied: "Applied", result_pending: "Waiting for a result",
  successful: "Successful", unsuccessful: "Not successful", withdrawn: "Withdrawn",
};

export interface LifecycleInput {
  status: string;
  /** Optional explicit outcome, when a person has recorded one. */
  outcome?: "successful" | "unsuccessful" | "withdrawn" | null;
  /** Required items ready / total (scholarship stage). */
  ready: number;
  total: number;
}

export function lifecycleOf(i: LifecycleInput): Lifecycle {
  if (i.outcome) return i.outcome;
  switch (i.status) {
    case "saved": return "interested";
    case "submitted": return "applied";
    case "decision": return "result_pending";
    case "in-progress":
    default:
      return i.total > 0 && i.ready === i.total ? "ready" : "preparing";
  }
}

/** Stored status for a lifecycle state (inverse used only when something writes a new state). */
export function storedStatusFor(l: Lifecycle): "saved" | "in-progress" | "submitted" | "decision" {
  if (l === "interested") return "saved";
  if (l === "preparing" || l === "ready") return "in-progress";
  if (l === "applied") return "submitted";
  return "decision";
}
