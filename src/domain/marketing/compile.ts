/**
 * Marketing and conversion analytics for the admin. Pure: the caller supplies the event rows and the profile rows.
 *
 * Unit of measure: a VISITOR-DAY, one anonymous daily visitor hash on one day (the same unit as Insights). The hash cannot be linked across
 * days, so a conversion is credited to the visitor-day it happened on, with that visitor-day's first-seen country, channel and device.
 * That undercounts people who visit on one day and convert on another; the page says so. Groups smaller than 5 visitor-days are removed
 * (not merged) and how many were hidden is reported, the same privacy floor as the rest of the admin.
 */
export const FLOOR = 5;
export const MIN_FOR_COMPARISON = 30;

export interface EventRow {
  at: string; kind: "view" | "time" | "event"; visitor: string; path: string; name: string | null; referrer: string | null;
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; country: string | null; device: string | null; signed_in: boolean; plus: boolean;
}
export interface ProfileRow { country: string | null; plan: string | null; paid_until: string | null; plus_until: string | null; created_at?: string | null }

/** Stages, in funnel order. Each is the set of event names that count for that stage. */
export const STAGES = [
  { id: "signup", label: "Signed up", events: ["signup_email", "signup_google"] },
  { id: "saved", label: "Saved a scholarship", events: ["save_scholarship"] },
  { id: "applied", label: "Started an application", events: ["start_application"] },
  { id: "upgrade", label: "Tapped an upgrade button", events: ["upgrade_click"] },
  { id: "checkout", label: "Opened checkout", events: ["checkout_start"] },
  { id: "paid", label: "Paid for Plus", events: ["checkout_success"] },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
/** A visitor-day "converts" when it does something that moves a person toward being a user or a payer. */
const CONVERTING: readonly StageId[] = ["signup", "saved", "applied", "checkout", "paid"];
const TRIAL = "trial_start";

export interface Group {
  key: string; label: string; visitorDays: number; share: number; converted: number; conversionPct: number;
  stages: Record<StageId, number>;
}
export interface Marketing {
  days: number; asOf: string; truncated: boolean; rows: number;
  totals: { visitorDays: number; pageViews: number; converted: number; conversionPct: number; stages: Array<{ id: StageId; label: string; visitorDays: number; pctOfVisitors: number; pctOfPrevious: number | null }> };
  countries: Group[]; channels: Group[]; campaigns: Group[]; devices: Group[];
  hidden: { countries: number; channels: number; campaigns: number; devices: number; pages: number; registered: number };
  pages: Array<{ path: string; visitorDays: number; views: number; conversions: number }>;
  convertingPages: Array<{ path: string; conversions: number; visitorDays: number }>;
  trend: Array<{ date: string; visitorDays: number; converted: number }>;
  registered: Array<{ key: string; label: string; users: number; plus: number; sharePct: number }>;
  registeredTotal: { users: number; plus: number; withCountry: number };
  notes: Array<{ title: string; body: string }>;
}

const REGION = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export function countryLabel(code: string | null | undefined): string {
  const c = (code ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(c) || c === "XX") return "Unknown";
  try { return `${REGION?.of(c) ?? c} (${c})`; } catch { return c; }
}

const HOSTS: Array<[RegExp, string]> = [
  [/(^|\.)google\./, "Google"], [/(^|\.)bing\.com$/, "Bing"], [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "X (Twitter)"],
  [/(^|\.)(facebook\.com|fb\.com|l\.facebook\.com)$/, "Facebook"], [/(^|\.)instagram\.com$/, "Instagram"], [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "WhatsApp"], [/(^|\.)(t\.me|telegram\.org)$/, "Telegram"], [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"], [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)reddit\.com$/, "Reddit"],
];
/** utm_source wins (you tagged it on purpose); otherwise the referring site; otherwise direct. */
export function channelOf(r: Pick<EventRow, "utm_source" | "referrer">): string {
  const u = (r.utm_source ?? "").trim().toLowerCase();
  if (u) { const hit = HOSTS.find(([re]) => re.test(u.includes(".") ? u : `${u}.com`)); return hit ? hit[1] : `Tagged: ${u.slice(0, 40)}`; }
  const host = (r.referrer ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] ?? "";
  if (!host) return "Direct / app";
  const hit = HOSTS.find(([re]) => re.test(host));
  return hit ? hit[1] : host.slice(0, 60);
}

interface Day {
  date: string; country: string | null; device: string | null; channel: string | null; campaign: string | null; viewed: boolean;
  stages: Set<StageId>; trial: boolean; paths: Set<string>;
}
const emptyStages = (): Record<StageId, number> => ({ signup: 0, saved: 0, applied: 0, upgrade: 0, checkout: 0, paid: 0 });
const pct = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0);
const stageOf = (name: string | null): StageId | null => (name ? STAGES.find((s) => (s.events as readonly string[]).includes(name))?.id ?? null : null);

function group(days: Day[], keyOf: (d: Day) => string | null, labelOf: (k: string) => string, total: number): { groups: Group[]; hidden: number } {
  const m = new Map<string, Day[]>();
  for (const d of days) { const k = keyOf(d) ?? "unknown"; (m.get(k) ?? m.set(k, []).get(k)!).push(d); }
  const out: Group[] = [];
  let hidden = 0;
  for (const [key, ds] of m) {
    if (ds.length < FLOOR) { hidden++; continue; }
    const stages = emptyStages();
    let converted = 0;
    for (const d of ds) { for (const s of d.stages) stages[s]++; if (CONVERTING.some((s) => d.stages.has(s))) converted++; }
    out.push({ key, label: labelOf(key), visitorDays: ds.length, share: pct(ds.length, total), converted, conversionPct: pct(converted, ds.length), stages });
  }
  return { groups: out.sort((a, b) => b.visitorDays - a.visitorDays), hidden };
}

export function compileMarketing(events: EventRow[], profiles: ProfileRow[], o: { days: number; now: Date; truncated?: boolean }): Marketing {
  const byDay = new Map<string, Day>();
  const pagesViews = new Map<string, { vd: Set<string>; views: number; conv: number }>();
  const page = (p: string) => pagesViews.get(p) ?? pagesViews.set(p, { vd: new Set(), views: 0, conv: 0 }).get(p)!;
  let pageViews = 0;
  const ordered = [...events].sort((a, b) => a.at.localeCompare(b.at));
  for (const e of ordered) {
    if (/^\/(admin|api)(\/|$)/.test(e.path)) continue;
    const date = e.at.slice(0, 10);
    const key = `${e.visitor}|${date}`;
    const d = byDay.get(key) ?? byDay.set(key, { date, country: null, device: null, channel: null, campaign: null, viewed: false, stages: new Set(), trial: false, paths: new Set() }).get(key)!;
    d.country ??= e.country && /^[A-Za-z]{2}$/.test(e.country) ? e.country.toUpperCase() : null;
    d.device ??= e.device;
    if (d.channel === null && (e.referrer || e.utm_source)) d.channel = channelOf(e);
    d.campaign ??= e.utm_campaign ? e.utm_campaign.trim().toLowerCase().slice(0, 60) || null : null;
    if (e.kind === "view") { d.viewed = true; pageViews++; const p = page(e.path); p.views++; p.vd.add(key); }
    if (e.kind === "event") {
      const s = stageOf(e.name);
      if (s) { d.stages.add(s); if (CONVERTING.includes(s)) page(e.path).conv++; }
      if (e.name === TRIAL) d.trial = true;
    }
  }
  const days = [...byDay.values()].filter((d) => d.viewed || d.stages.size > 0);
  const total = days.length;
  for (const d of days) d.channel ??= "Direct / app";

  const converted = days.filter((d) => CONVERTING.some((s) => d.stages.has(s))).length;
  let prev: number | null = null;
  const stageTotals = STAGES.map((s) => {
    const n = days.filter((d) => d.stages.has(s.id)).length;
    const row = { id: s.id, label: s.label, visitorDays: n, pctOfVisitors: pct(n, total), pctOfPrevious: prev === null ? null : pct(n, prev) };
    prev = n;
    return row;
  });

  const countries = group(days, (d) => d.country, (k) => (k === "unknown" ? "Unknown" : countryLabel(k)), total);
  const channels = group(days, (d) => d.channel, (k) => k, total);
  const campaigns = group(days.filter((d) => d.campaign), (d) => d.campaign, (k) => k, days.filter((d) => d.campaign).length);
  const devices = group(days, (d) => d.device, (k) => (k === "unknown" ? "Unknown" : k[0]!.toUpperCase() + k.slice(1)), total);

  const allPages = [...pagesViews].map(([path, v]) => ({ path, visitorDays: v.vd.size, views: v.views, conversions: v.conv }));
  const shown = allPages.filter((p) => p.visitorDays >= FLOOR).sort((a, b) => b.visitorDays - a.visitorDays);
  const conv = allPages.filter((p) => p.conversions >= FLOOR).sort((a, b) => b.conversions - a.conversions).slice(0, 10).map((p) => ({ path: p.path, conversions: p.conversions, visitorDays: p.visitorDays }));

  const dayMap = new Map<string, { vd: number; c: number }>();
  for (const d of days) { const x = dayMap.get(d.date) ?? dayMap.set(d.date, { vd: 0, c: 0 }).get(d.date)!; x.vd++; if (CONVERTING.some((s) => d.stages.has(s))) x.c++; }
  const trend = [...dayMap].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => ({ date, visitorDays: v.vd, converted: v.c }));

  // Registered users by country (self-stated on the profile). A country is shown only with at least 5 users.
  const now = o.now.getTime();
  const plusNow = (p: ProfileRow) => p.plan === "plus" || (p.paid_until != null && Date.parse(p.paid_until) > now) || (p.plus_until != null && Date.parse(p.plus_until) > now);
  const reg = new Map<string, { users: number; plus: number }>();
  let withCountry = 0;
  for (const p of profiles) {
    const c = p.country && /^[A-Za-z]{2}$/.test(p.country) ? p.country.toUpperCase() : null;
    if (!c) continue;
    withCountry++;
    const x = reg.get(c) ?? reg.set(c, { users: 0, plus: 0 }).get(c)!;
    x.users++;
    if (plusNow(p)) x.plus++;
  }
  let hiddenReg = 0;
  const registered = [...reg].filter(([, v]) => (v.users >= FLOOR ? true : (hiddenReg++, false))).map(([key, v]) => ({ key, label: countryLabel(key), users: v.users, plus: v.plus, sharePct: pct(v.users, withCountry) })).sort((a, b) => b.users - a.users);

  return {
    days: o.days, asOf: o.now.toISOString(), truncated: Boolean(o.truncated), rows: events.length,
    totals: { visitorDays: total, pageViews, converted, conversionPct: pct(converted, total), stages: stageTotals },
    countries: countries.groups, channels: channels.groups, campaigns: campaigns.groups, devices: devices.groups,
    hidden: { countries: countries.hidden, channels: channels.hidden, campaigns: campaigns.hidden, devices: devices.hidden, pages: allPages.length - shown.length, registered: hiddenReg },
    pages: shown.slice(0, 15), convertingPages: conv, trend, registered: registered.slice(0, 15),
    registeredTotal: { users: profiles.length, plus: profiles.filter(plusNow).length, withCountry },
    notes: notes({ total, converted, countries: countries.groups, channels: channels.groups, stages: stageTotals, truncated: Boolean(o.truncated) }),
  };
}

function notes(i: { total: number; converted: number; countries: Group[]; channels: Group[]; stages: Marketing["totals"]["stages"]; truncated: boolean }): Marketing["notes"] {
  const out: Marketing["notes"] = [];
  if (i.total < MIN_FOR_COMPARISON) {
    out.push({ title: "Too little traffic to compare yet", body: `Only ${i.total} visitor-days in this window. Comparisons between countries or channels need at least ${MIN_FOR_COMPARISON} visitor-days each to mean anything. Tag every link you share, for example ?utm_source=whatsapp&utm_campaign=october-roundup, so each channel shows up here.` });
  }
  const comparable = (g: Group[]) => g.filter((x) => x.visitorDays >= MIN_FOR_COMPARISON && x.key !== "unknown");
  const ch = comparable(i.channels);
  if (ch.length >= 2) {
    const best = [...ch].sort((a, b) => b.conversionPct - a.conversionPct)[0]!;
    const biggest = ch[0]!;
    out.push({ title: `${best.label} converts best: ${best.conversionPct}% of its visitor-days`, body: `${biggest.label} brings the most traffic (${biggest.visitorDays} visitor-days, ${biggest.conversionPct}% convert). Compare effort and cost before shifting spend, and remember these are daily visitor counts, not unique people.` });
  }
  const co = comparable(i.countries);
  if (co.length >= 2) {
    const best = [...co].sort((a, b) => b.conversionPct - a.conversionPct)[0]!;
    out.push({ title: `${best.label} converts best among countries: ${best.conversionPct}%`, body: `The largest country is ${co[0]!.label} with ${co[0]!.share}% of visitor-days. A country that converts well with little traffic is the cheapest place to grow.` });
  }
  const worst = i.stages.slice(1).filter((s) => s.pctOfPrevious !== null && i.stages[i.stages.indexOf(s) - 1]!.visitorDays >= MIN_FOR_COMPARISON).sort((a, b) => (a.pctOfPrevious ?? 100) - (b.pctOfPrevious ?? 100))[0];
  if (worst) out.push({ title: `Biggest drop: only ${worst.pctOfPrevious}% reach "${worst.label}" from the step before`, body: "This is the step to improve first. These steps are counted per visitor-day, so a person who completes them on different days is under-counted." });
  if (i.truncated) out.push({ title: "This window was capped", body: "There were more events than the page reads at once, so the oldest ones are left out. Use a shorter window for exact figures." });
  return out;
}
