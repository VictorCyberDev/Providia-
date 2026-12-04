/**
 * Private Funding Command Center counts; never score an unconfirmed source as
 * an active opportunity, however complete the user's own checklist may be.
 * Keep the missing-record count separate so saved work is not silently lost.
 */
export interface FundingSummaryRow {
  submitted: boolean;
  closed: boolean;
  warning: boolean;
  sourceUnconfirmed: boolean;
  days: number | null;
  eligibility: string;
}

export function summarizeFunding(rows: readonly FundingSummaryRow[], missingCount = 0) {
  const outstanding = rows.filter((r) => !r.submitted);
  const actionable = outstanding.filter((r) => !r.closed && !r.warning && !r.sourceUnconfirmed);
  return {
    active: actionable.length,
    urgent: actionable.filter((r) => r.days !== null && r.days >= 0 && r.days <= 14).length,
    needsInfo: Math.max(0, missingCount) + outstanding.filter((r) =>
      r.closed || r.warning || r.sourceUnconfirmed || r.eligibility === "cannot-tell" || r.eligibility === "likely",
    ).length,
  };
}
