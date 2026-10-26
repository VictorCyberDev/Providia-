import type { SectionView } from "@/lib/control-room/model";

/**
 * The owner briefing. Three tiers keep it from crowding you:
 *   urgent    something is broken or critical right now (a critical tile, or a section that cannot be read). Sent at once, once per day per problem.
 *   daily     one short message: decisions waiting for you, things that need attention, and what users are doing. Capped.
 *   on demand everything else stays in the admin pages; the briefing only says how many more there are.
 * Every item says what happened and what to do, with a link. Pure: the caller supplies the data.
 */
export const URGENT_CAP = 5;
export const DAILY_CAP = 8;

export interface BriefingItem { key: string; title: string; detail: string; action: string; href: string }
export interface Pipeline {
  byState?: Record<string, number>; qualifiedUndrafted?: number; draftsAwaitingApproval?: number; approvedNotSent?: number; sentAwaitingReply?: number;
  followUpsDue?: number; replies30d?: number; agreed30d?: number; declined30d?: number;
}
export interface Interactions { days: number; pages: Array<{ path: string; visitorDays: number }>; events: Array<{ event: string; visitorDays: number }>; hiddenPages: number; hiddenEvents: number; floor: number }
export interface BriefingInput { asOf: string; sections: SectionView[]; pipeline: Pipeline | null; interactions: Interactions | null; unavailable?: string[] }
export interface Briefing {
  asOf: string;
  urgent: BriefingItem[];
  urgentMore: number;
  daily: BriefingItem[];
  dailyMore: number;
  usage: { days: number; pages: Array<{ path: string; visitorDays: number }>; events: Array<{ event: string; visitorDays: number }>; hidden: number } | null;
  pipeline: Pipeline | null;
  notAvailable: string[];
}

const n = (v: number | undefined) => v ?? 0;
const plural = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;

export function compileBriefing(i: BriefingInput): Briefing {
  const urgent: BriefingItem[] = [];
  const attention: BriefingItem[] = [];
  const notAvailable = [...(i.unavailable ?? [])];

  for (const s of i.sections) {
    if (s.state === "unavailable") {
      if (s.id === "platform" || s.id === "billing") urgent.push({ key: `section:${s.id}`, title: `${s.title} cannot be read`, detail: s.reason ?? "unknown reason", action: "Open the control room and check the database connection.", href: "/admin/control-room" });
      else notAvailable.push(s.title);
      continue;
    }
    for (const t of s.tiles) {
      if (t.state !== "ok") continue;
      const item: BriefingItem = { key: `tile:${s.id}:${t.id}`, title: `${t.label}: ${t.value ?? "n/a"}`, detail: t.detail ?? t.definition, action: `Open ${s.title} in the control room.`, href: `/admin/control-room#${s.id}` };
      if (t.tone === "critical") urgent.push(item);
      else if (t.tone === "attention") attention.push(item);
    }
  }

  const p = i.pipeline;
  const decisions: BriefingItem[] = [];
  if (p) {
    if (n(p.draftsAwaitingApproval)) decisions.push({ key: "leads:drafts", title: `${plural(n(p.draftsAwaitingApproval), "outreach draft")} waiting for your approval`, detail: "Each draft comes from a qualified lead and shows why we are contacting them.", action: "Review and approve or reject.", href: "/admin/leads" });
    if (n(p.approvedNotSent)) decisions.push({ key: "leads:approved", title: `${plural(n(p.approvedNotSent), "approved message")} not sent yet`, detail: "Approved text is ready to export or send.", action: "Export it or send it.", href: "/admin/leads" });
    if (n(p.followUpsDue)) decisions.push({ key: "leads:followups", title: `${plural(n(p.followUpsDue), "follow-up")} due`, detail: "Sent more than 10 days ago with no reply. One follow-up is allowed, then we stop.", action: "Decide whether to follow up or close it.", href: "/admin/leads" });
    if (n(p.qualifiedUndrafted)) decisions.push({ key: "leads:qualified", title: `${plural(n(p.qualifiedUndrafted), "qualified lead")} with no draft`, detail: "These passed every qualification check and are less than 14 days old.", action: "Create drafts for the ones you want to pursue.", href: "/admin/leads" });
    if (n(p.replies30d)) decisions.push({ key: "leads:replies", title: `${plural(n(p.replies30d), "reply", "replies")} in the last 30 days`, detail: `${n(p.agreed30d)} agreed, ${n(p.declined30d)} declined.`, action: "Record outcomes and follow through on agreements.", href: "/admin/leads" });
  } else notAvailable.push("Lead pipeline");

  const urgentShown = urgent.slice(0, URGENT_CAP);
  const dailyAll = [...decisions, ...attention];
  const usage = i.interactions
    ? { days: i.interactions.days, pages: i.interactions.pages.slice(0, 5), events: i.interactions.events.slice(0, 5), hidden: i.interactions.hiddenPages + i.interactions.hiddenEvents }
    : null;
  if (!i.interactions) notAvailable.push("User interactions");

  return {
    asOf: i.asOf, urgent: urgentShown, urgentMore: Math.max(0, urgent.length - URGENT_CAP), daily: dailyAll.slice(0, DAILY_CAP), dailyMore: Math.max(0, dailyAll.length - DAILY_CAP),
    usage, pipeline: p, notAvailable: [...new Set(notAvailable)],
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Plain, short HTML for the email. No tracking pixels, no images. */
export function briefingHtml(b: Briefing, siteUrl: string, kind: "daily" | "urgent"): string {
  const link = (h: string) => `${siteUrl.replace(/\/$/, "")}${h}`;
  const list = (items: BriefingItem[]) => items.map((x) => `<li style="margin:0 0 10px"><b>${esc(x.title)}</b><br>${esc(x.detail)}<br><a href="${esc(link(x.href))}">${esc(x.action)}</a></li>`).join("");
  const parts: string[] = [];
  if (b.urgent.length) parts.push(`<h2 style="font-size:16px">Needs you now</h2><ul style="padding-left:18px">${list(b.urgent)}</ul>${b.urgentMore ? `<p>+${b.urgentMore} more in the control room.</p>` : ""}`);
  if (kind === "daily") {
    if (b.daily.length) parts.push(`<h2 style="font-size:16px">Today</h2><ul style="padding-left:18px">${list(b.daily)}</ul>${b.dailyMore ? `<p>+${b.dailyMore} more in the admin.</p>` : ""}`);
    else parts.push("<p>Nothing needs your decision today.</p>");
    if (b.usage) {
      const pg = b.usage.pages.map((x) => `<li>${esc(x.path)}: ${x.visitorDays} visitor-days</li>`).join("");
      const ev = b.usage.events.map((x) => `<li>${esc(x.event.replaceAll("_", " "))}: ${x.visitorDays}</li>`).join("");
      parts.push(`<h2 style="font-size:16px">What people did (last ${b.usage.days} days)</h2><p style="margin:0">Pages</p><ul style="padding-left:18px">${pg || "<li>Not enough traffic to report.</li>"}</ul><p style="margin:0">Actions</p><ul style="padding-left:18px">${ev || "<li>Not enough activity to report.</li>"}</ul>${b.usage.hidden ? `<p style="color:#667">${b.usage.hidden} smaller groups are hidden to protect privacy.</p>` : ""}`);
    }
    if (b.notAvailable.length) parts.push(`<p style="color:#667">Could not be read: ${esc(b.notAvailable.join(", "))}.</p>`);
  }
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:22px;color:#1f2328">${parts.join("")}</div>`;
}
