import type { Letterhead } from "@/data/letterheads";
import { GLOBAL_INSTITUTIONS } from "@/data/institutions-global";

/**
 * Fail-closed permission check for user-published *international* institutional
 * stationery. It is not a substitute for manual legal/institutional review:
 * the named reviewer must examine the actual grant to Providia.
 */
export function isInternationalStationeryAuthorized(record: Letterhead): boolean {
  if (record.country === "NG") return true; // Legacy Nigerian library is outside this migration.
  const listed = GLOBAL_INSTITUTIONS.find(
    (school) => school.country === record.country && school.institution === record.institution,
  );
  if (!listed || record.stationeryAuthorization !== "approved") return false;
  if (!record.authorizationReviewedBy?.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(record.authorizationReviewedAt ?? "")) return false;
  const reviewedAt = Date.parse(record.authorizationReviewedAt);
  if (!Number.isFinite(reviewedAt) || reviewedAt > Date.now()) return false;
  try {
    const url = new URL(record.authorizationEvidenceUrl ?? "");
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return false;
  } catch {
    return false;
  }
  return true;
}
