import type { SourceDeadline } from "./deadline";

/**
 * Listings carry a date and a free-text note. A time zone is used ONLY when the note is exactly "HH:MM ZONE" (or a
 * structured deadline is supplied) with a zone that names a single offset. Anything else stays date-only and is flagged
 * "time zone not stated": we never guess.
 */
const ZONES: Record<string, { zone: string }> = {
  GMT: { zone: "Etc/GMT" }, UTC: { zone: "Etc/UTC" }, WAT: { zone: "Africa/Lagos" }, CAT: { zone: "Africa/Maputo" },
  EAT: { zone: "Africa/Nairobi" }, SAST: { zone: "Africa/Johannesburg" },
};

export function deadlineFromListing(o: { deadline: string; deadlineNote?: string; deadlineAt?: { time: string; timeZone: string; zoneLabel?: string } }): SourceDeadline {
  const date = o.deadline.slice(0, 10);
  if (o.deadlineAt) return { date, time: o.deadlineAt.time, timeZone: o.deadlineAt.timeZone, ...(o.deadlineAt.zoneLabel ? { zoneLabel: o.deadlineAt.zoneLabel } : {}) };
  const m = (o.deadlineNote ?? "").trim().match(/^(\d{1,2}):(\d{2})\s+([A-Z]{3,4})$/);
  const z = m ? ZONES[m[3]!] : undefined;
  if (m && z && Number(m[1]) < 24 && Number(m[2]) < 60) return { date, time: `${m[1]!.padStart(2, "0")}:${m[2]}`, timeZone: z.zone, zoneLabel: m[3]! };
  return { date };
}
