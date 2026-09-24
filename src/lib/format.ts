export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en")}`;
  }
}

/** Days from `now` until ISO date (negative when past). Uses UTC midnight to avoid TZ flicker. */
export function daysUntil(iso: string, now: Date = new Date()): number {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00Z" : ""));
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((d.getTime() - today) / 86_400_000);
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00Z" : ""));
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(d);
}

export function deadlineLabel(iso: string, now?: Date): { text: string; tone: "danger" | "warning" | "neutral" | "closed" } {
  const d = daysUntil(iso, now);
  if (d < 0) return { text: "Closed", tone: "closed" };
  if (d === 0) return { text: "Closes today", tone: "danger" };
  if (d === 1) return { text: "Closes tomorrow", tone: "danger" };
  if (d <= 7) return { text: `${d} days left`, tone: "danger" };
  if (d <= 21) return { text: `${d} days left`, tone: "warning" };
  return { text: formatDate(iso, { day: "numeric", month: "short" }), tone: "neutral" };
}

export function relativeTime(ts: number, now = Date.now()): string {
  const s = Math.round((now - ts) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} d ago`;
}
