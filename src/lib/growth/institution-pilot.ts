export const MIN_COHORT_REPORT_SESSIONS = 5;
export const MAX_PILOT_SEATS = 50;
export const PILOT_LENGTH_WEEKS = 4;

export function institutionPilotEnabled(value: string | undefined): boolean {
  return value === "1";
}

/** This is a disclosure rule only; an organization never receives a person's activity. */
export function cohortSummary(
  uniqueSessions: number,
  completedSaves: number,
): { status: "suppressed" } | { status: "ready"; uniqueSessions: number; completedSaves: number; saveRatePercent: number } {
  if (!Number.isSafeInteger(uniqueSessions) || !Number.isSafeInteger(completedSaves)
      || uniqueSessions < MIN_COHORT_REPORT_SESSIONS || completedSaves < MIN_COHORT_REPORT_SESSIONS
      || completedSaves > uniqueSessions || uniqueSessions - completedSaves < MIN_COHORT_REPORT_SESSIONS) {
    return { status: "suppressed" };
  }
  return { status: "ready", uniqueSessions, completedSaves, saveRatePercent: Math.round(completedSaves * 100 / uniqueSessions) };
}
