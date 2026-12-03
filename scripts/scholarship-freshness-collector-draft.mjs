// Integration draft; intentionally not imported by production application code.
export function planCatalogueRecheck(record, today, freshnessRow) {
  if (!record || typeof today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return {kind:"no_change"};
  if (/^scholarship-v1:/.test(record.intakeBatch ?? "")) {
    // The server-only observation projection, not the caller's timestamp, controls display.
    const observed = freshnessRow?.freshest_verified_at;
    if (freshnessRow?.managed !== true || typeof observed !== "string" || !Number.isFinite(Date.parse(observed)) ||
        new Date(observed).toISOString().slice(0,10) !== today) return {kind:"hold_managed",writeRecord:false};
    return {kind:"project_freshness",writeRecord:false,displayDate:today,observedAt:observed};
  }
  if (freshnessRow?.managed === true) return {kind:"hold_managed",writeRecord:false};
  if (record.lastVerified === today) return {kind:"no_change"};
  return {kind:"legacy_write",writeRecord:true,record:{...record,lastVerified:today}};
}
