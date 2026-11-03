/**
 * Deadlines keep their SOURCE timezone and source wall-clock time; the viewer's local time is secondary.
 * A deadline with no source timezone is never converted: we show the date and say the time is unstated.
 */
export interface SourceDeadline {
  /** ISO date "YYYY-MM-DD" as printed by the source. */
  date: string;
  /** "HH:mm" 24h wall-clock at the source, if the source gives one. */
  time?: string;
  /** IANA zone of the source, e.g. "America/New_York". Required to convert. */
  timeZone?: string;
  /** Short label for display, e.g. "ET". */
  zoneLabel?: string;
}

export interface DeadlineDisplay {
  primary: string;
  secondary?: string;
  /** True when we could not convert (no source timezone or time). */
  ambiguous: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(d: string, t: string) {
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return { y: y!, m: m!, d: day!, hh: hh!, mm: mm! };
}

/** Offset (ms) of `zone` from UTC at the given instant. */
function zoneOffset(instant: number, zone: string): number {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const p = Object.fromEntries(f.formatToParts(new Date(instant)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant of a wall-clock time in an IANA zone. */
export function instantAt(date: string, time: string, zone: string): number {
  const { y, m, d, hh, mm } = parts(date, time);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - zoneOffset(guess, zone);
  t = guess - zoneOffset(t, zone); // second pass settles DST edges
  return t;
}

const hm = (hh: number, mm: number) => {
  const h12 = ((hh + 11) % 12) + 1;
  return `${h12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
};
const dm = (y: number, m: number, d: number) => `${MONTHS[m - 1]} ${d}`;

export function formatDeadline(dl: SourceDeadline, viewerZone?: string): DeadlineDisplay {
  const [y, m, d] = dl.date.split("-").map(Number);
  const dateText = dm(y!, m!, d!);
  if (!dl.time || !dl.timeZone) {
    return { primary: `Closes ${dateText}`, ambiguous: true, secondary: "The official page does not state a time zone. Check it before you rely on the time." };
  }
  const { hh, mm } = parts(dl.date, dl.time);
  const label = dl.zoneLabel ?? dl.timeZone;
  const primary = `Closes ${dateText} at ${hm(hh, mm)} ${label}`;
  if (!viewerZone || viewerZone === dl.timeZone) return { primary, ambiguous: false };
  const at = instantAt(dl.date, dl.time, dl.timeZone);
  const f = new Intl.DateTimeFormat("en-US", { timeZone: viewerZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const p = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
  return { primary, secondary: `That's ${dm(p.year!, p.month!, p.day!)} at ${hm(p.hour!, p.minute!)} your time.`, ambiguous: false };
}
