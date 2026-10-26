/**
 * How recently a listing was checked against its official page. This is a statement about WHEN we looked, derived
 * from `lastVerified`. It is not verification: "Verified" is reserved for strict per-field provenance
 * (isProvidiaVerified in src/lib/intel/verification.ts) and is not shown to the public. Wording: src/lib/trust-glossary.ts.
 */

import { CHECK_LABEL, RECENT_DAYS } from "./trust-glossary";

export { RECENT_DAYS };

export type RecencyState = "recent" | "stale" | "unknown";
export interface Recency {
  state: RecencyState;
  /** Whole days since the check (never negative), or null when the date is missing or invalid. */
  days: number | null;
  /** Student-facing wording, for example "Checked 3 days ago". */
  label: string;
}

const DAY = 86_400_000;
const dayNo = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

export function recencyOf(lastVerified: string | undefined, today: string): Recency {
  const checked = lastVerified ? dayNo(lastVerified) : NaN;
  const now = dayNo(today);
  if (!Number.isFinite(checked) || !Number.isFinite(now)) return { state: "unknown", days: null, label: CHECK_LABEL.unknown };
  const days = Math.max(0, now - checked);
  if (days > RECENT_DAYS) return { state: "stale", days, label: CHECK_LABEL.stale };
  if (days === 0) return { state: "recent", days, label: CHECK_LABEL.today };
  if (days === 1) return { state: "recent", days, label: CHECK_LABEL.oneDay };
  return { state: "recent", days, label: CHECK_LABEL.days(days) };
}
