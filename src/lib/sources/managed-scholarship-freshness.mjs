/** Pure rollout decisions shared by Next server routes and the collector. No secret keys here. */
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const utcDate = (timestamp) => {
  if (typeof timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(timestamp) ||
      !/(?:Z|[+-]00:00)$/i.test(timestamp)) return null;
  const value = new Date(timestamp);
  return Number.isFinite(value.valueOf()) ? value.toISOString().slice(0,10) : null;
};
export function managedScholarshipRecord(record) {
  return typeof record?.intakeBatch === "string" && record.intakeBatch.startsWith("scholarship-v1:");
}

/** Managed facts stay sealed even while their read-only pilot is off. */
export function legacyVerifiedDateUpdate(record, today) {
  if (!record || managedScholarshipRecord(record) || !datePattern.test(today) || record.lastVerified === today) return null;
  return { ...record, lastVerified: today };
}

export function scholarshipFreshnessPilotAllows(env, slug) {
  if (env?.PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS !== "1" || typeof slug !== "string" || !slugPattern.test(slug)) return false;
  const entries = (env.PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS_SLUGS ?? "").split(",").map(s => s.trim());
  return entries.length <= 3 && entries.every(s => slugPattern.test(s)) &&
    new Set(entries).size === entries.length && entries.includes(slug);
}

/** A projection never replaces the approved record’s source dates, facts, or metadata. */
export async function scholarshipPilotRecheckDate({ slug, deadline, approvedCheckDate, env, lookup, now = new Date() }) {
  if (!scholarshipFreshnessPilotAllows(env, slug) || !datePattern.test(approvedCheckDate) ||
      !datePattern.test(deadline) || deadline <= now.toISOString().slice(0,10)) return null;
  try {
    const rows = await lookup(slug);
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.managed !== true) return null;
    const stamp = rows[0].freshest_verified_at;
    const day = utcDate(stamp);
    if (!day || day <= approvedCheckDate || new Date(stamp) > now) return null;
    return day;
  } catch {
    return null;
  }
}
