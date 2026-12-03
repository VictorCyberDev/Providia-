export const MIN_REPORT_CELL = 5;
export const PILOT_WEEKS = 4;
const PERIOD_MS = PILOT_WEEKS * 7 * 24 * 60 * 60 * 1000;
const FINALIZATION_MS = 24 * 60 * 60 * 1000;
const HOLD = Object.freeze({status: "suppressed"});

function utcMidnight(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const ms = Date.parse(s + "T00:00:00.000Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === s ? ms : null;
}

/**
 * Prepare ONE candidate partner report from already aggregated, consented sessions.
 * The caller must privately mark the cohort released before sending any report and
 * verify earlier releases/overlap; this function neither persists nor publishes.
 * Outputs intentionally contain no raw counts, dates, cohort code, or error reasons.
 */
export function prepareInstitutionReadout(input) {
  if (!input || input.scope !== "whole-cohort" || input.overlapsPreviousRelease !== false ||
      input.previousReleaseCount !== 0 || input.analyticsConsentEnforced !== true ||
      input.exactExternalCampaignMatch !== true || input.persistedExplicitSaveMatchedInSameSession !== true) return HOLD;
  const start = utcMidnight(input.startUtc);
  const end = utcMidnight(input.endUtcExclusive);
  const observed = utcMidnight(input.observedThroughUtc);
  if (start === null || end === null || observed === null || end - start !== PERIOD_MS || observed < end + FINALIZATION_MS) return HOLD;
  const sessions = input.consentedEligibleSessions;
  const saves = input.sessionsWithVerifiedFirstSave;
  if (!Number.isSafeInteger(sessions) || !Number.isSafeInteger(saves) ||
      saves < MIN_REPORT_CELL || sessions - saves < MIN_REPORT_CELL) return HOLD;
  const pct = (saves / sessions) * 100;
  const rateBand = pct < 25 ? "under-25%" : pct < 50 ? "25-to-under-50%" : pct < 75 ? "50-to-under-75%" : "75%-or-above";
  return Object.freeze({status: "ready-for-private-review", rateBand});
}
