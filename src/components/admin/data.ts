/**
 * Admin sample data. EVERY number here is fictional sample data for the demo
 * build (AdminOverview / AdminOps boards) and is labelled "Sample" in the UI.
 */
import { DEMO_TODAY } from "@/data";
import type { EmailQuotaState } from "@/lib/store";

export const UPDATED_LABEL = "Sample data · updated 2 min ago";

export interface Kpi {
  label: string;
  value: string;
  delta: string;
  /** Direction of the change, shown with an arrow + sign (never colour alone). */
  dir: "up" | "down";
  note?: string;
}

export const KPIS: Kpi[] = [
  { label: "Sign-ups", value: "3,912", delta: "+14%", dir: "up", note: "vs prior 30d" },
  { label: "Verified users", value: "3,406", delta: "+12%", dir: "up", note: "87% of sign-ups" },
  { label: "Active users (7d)", value: "5,188", delta: "+9%", dir: "up" },
  { label: "Paid", value: "121", delta: "+22%", dir: "up", note: "3.1% of active" },
  { label: "Free", value: "5,067", delta: "+8%", dir: "up" },
  { label: "Visit → sign-up", value: "8.1%", delta: "−0.4 pt", dir: "down" },
];

/* ---------- Sign-ups by method: 30 daily stacked bars ---------- */

export interface DayPoint {
  date: string; // ISO
  email: number;
  google: number;
}

const TOTAL_EMAIL = 2269; // 58% of 3,912
const TOTAL_GOOGLE = 1643; // 42%

function scaleTo(raw: number[], total: number): number[] {
  const sum = raw.reduce((a, b) => a + b, 0);
  const out = raw.map((v) => Math.round((v / sum) * total));
  const diff = total - out.reduce((a, b) => a + b, 0);
  out[out.length - 1] = (out[out.length - 1] ?? 0) + diff;
  return out;
}

function buildDays(): DayPoint[] {
  const end = new Date(`${DEMO_TODAY}T00:00:00Z`).getTime();
  const e: number[] = [];
  const g: number[] = [];
  for (let i = 0; i < 30; i++) {
    const weekend = [0, 6].includes(new Date(end - (29 - i) * 86_400_000).getUTCDay());
    e.push(62 + i * 0.9 + 14 * Math.sin(i / 3.1) - (weekend ? 12 : 0));
    g.push(50 + i * 0.35 + 8 * Math.cos(i / 4.2) - (weekend ? 6 : 0));
  }
  const es = scaleTo(e, TOTAL_EMAIL);
  const gs = scaleTo(g, TOTAL_GOOGLE);
  return es.map((email, i) => ({
    date: new Date(end - (29 - i) * 86_400_000).toISOString().slice(0, 10),
    email,
    google: gs[i] ?? 0,
  }));
}

export const SIGNUP_DAYS: DayPoint[] = buildDays();
export const SIGNUP_SHARE = { email: 58, google: 42 } as const;

export const fmtDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/* ---------- Users by country ---------- */

export const COUNTRIES = [
  { label: "Nigeria", value: 2410 },
  { label: "Ghana", value: 402 },
  { label: "Kenya", value: 318 },
  { label: "India", value: 244 },
  { label: "South Africa", value: 181 },
  { label: "Other", value: 357 },
];

/* ---------- Funnel ---------- */

export const FUNNEL = [
  { label: "Visited", value: 48210, pct: "100%" },
  { label: "Signed up", value: 3912, pct: "8.1%" },
  { label: "Email verified", value: 3406, pct: "7.1%" },
  { label: "Profile complete", value: 2170, pct: "4.5%" },
  { label: "First application", value: 894, pct: "1.9%" },
  { label: "Paid", value: 121, pct: "0.25%" },
];

/* ---------- Education level & plan ---------- */

export const LEVELS = [
  { label: "Secondary", value: 18 },
  { label: "Undergraduate", value: 61 },
  { label: "Postgraduate", value: 21 },
];

/* ---------- Email & sign-in health, driven by the demo quota state ---------- */

export interface QuotaView {
  pct: number;
  sent: number;
  cap: number;
  status: string;
  banner: { strong: string; rest: string } | null;
  delayed: string;
}

export function quotaView(state: EmailQuotaState): QuotaView {
  const base = { cap: 3000, delayed: "38 sign-ups" };
  switch (state) {
    case "slow":
      return {
        ...base,
        pct: 91,
        sent: 2730,
        status: "Slow delivery · codes taking 2–5 min",
        banner: { strong: "Email quota at 91% and delivery is slow.", rest: "Code screens now say “Your code is on its way” and offer Google instead." },
      };
    case "capped":
      return {
        ...base,
        pct: 100,
        sent: 3000,
        delayed: "112 sign-ups",
        status: "Daily cap reached · new codes paused until ~2:00 pm",
        banner: { strong: "Daily email cap reached.", rest: "New codes are paused. People can still log in with a password or Google." },
      };
    case "queued":
      return {
        ...base,
        pct: 100,
        sent: 3000,
        delayed: "64 sign-ups",
        status: "Queued codes · next send ~1:40 pm",
        banner: { strong: "Email quota reached, codes are queued.", rest: "Each person sees their place in the queue and an estimated send time." },
      };
    default:
      return {
        ...base,
        pct: 91,
        sent: 2730,
        status: "Delivering normally · near daily cap",
        banner: { strong: "Email quota at 91% today.", rest: "Code requests will queue after 300 more. Upgrade the sending plan or enable queued codes." },
      };
  }
}

export const EMAIL_STATS = [
  { label: "Codes requested → verified", value: "4,012 → 3,406 (85%)" },
  { label: "Resend rate", value: "11.4%" },
  { label: "Bounce rate", value: "0.9%" },
  { label: "Complaint rate", value: "0.02%" },
  { label: "Failed delivery", value: "Kenya 2.1% · others <1%" },
];

export const DATA_QUALITY = [
  { label: "Phone numbers failing format check", value: "2.7%", flag: true },
  { label: "Country detection overridden", value: "3.8%", note: "Top override: detected UK → Nigeria (VPN users)", flag: false },
  { label: "Disposable emails blocked", value: "146", flag: false },
];

export const INSIGHTS = [
  { tag: "Onboarding", text: "Upload step loses 22% on Android Go devices. Test typed-first ordering for WAEC." },
  { tag: "Sign-in", text: "Google sign-ups verify 100% vs 85% for email. Consider making Google the first button in Kenya, where email delivery fails more." },
  { tag: "Content", text: "Articles with a Providia Insight box earn 2.3× more “Start application” taps." },
];

/* ---------- Ops ---------- */

export interface EditorialItem {
  id: string;
  title: string;
  slug?: string;
  editor: string;
  gates: { sources: boolean; facts: boolean; insight: boolean };
  status: "published" | "review" | "draft" | "thin" | "rejected";
}

export const EDITORS = ["[Editor A]", "[Editor B]", "[Editor C]"];

export const EDITORIAL: EditorialItem[] = [
  { id: "ed1", title: "Delta Futures Engineering Scholarship 2026", slug: "delta-futures-engineering-2026", editor: "[Editor A]", gates: { sources: true, facts: true, insight: true }, status: "published" },
  { id: "ed2", title: "Meridian Master’s Fellowship 2027", editor: "[Editor B]", gates: { sources: true, facts: true, insight: false }, status: "review" },
  { id: "ed3", title: "Harbourline Tech Bursary", editor: "", gates: { sources: true, facts: false, insight: false }, status: "draft" },
  { id: "ed4", title: "“Top 10 Canada grants”", editor: "", gates: { sources: false, facts: false, insight: false }, status: "thin" },
];

export const TOP_CONTENT = [
  { page: "Delta Futures Engineering Scholarship 2026", views: 18420, taps: 1204 },
  { page: "Albion Global Master’s Award 2027/28 guide", views: 11930, taps: 642 },
  { page: "Nigeria hub", views: 9812, taps: null },
  { page: "Rhine Development Postgraduate Scholarship explained", views: 6240, taps: 311 },
];

export const TRUST_QUEUE = [
  { id: "t1", listing: "“Guaranteed” Canada Study Grant", signals: "Fee · guarantee · not listed", level: "warning" as const, action: "Review" as const },
  { id: "t2", listing: "Global Excellence Scholarship (user report)", signals: "Payment · urgency", level: "warning" as const, action: "Review" as const },
  { id: "t3", listing: "Crestfield State STEM Bursary", signals: "Deadline changed on source", level: "unverified" as const, action: "Re-verify" as const },
];

export const CONSENT_RATES = [
  { label: "Analytics", value: 46 },
  { label: "Personalisation", value: 38 },
  { label: "Advertising", value: 31 },
  { label: "AI reads profile", value: 64 },
  { label: "Weekly digest", value: 12 },
];

export const DSRS = [
  { kind: "Export", id: "DSR-311", due: "3 days left", urgent: true, done: false },
  { kind: "Delete", id: "DSR-310", due: "Grace ends 18 Oct", urgent: false, done: false },
  { kind: "Access", id: "DSR-309", due: "Due tomorrow", urgent: true, done: false },
  { kind: "Correction", id: "DSR-305", due: "Done", urgent: false, done: true },
];

/* ---------- CSV export (real download of the sample tables) ---------- */

type Cell = string | number | null | undefined;

function csvCell(v: Cell): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(sections: Array<{ title: string; head: string[]; rows: Cell[][] }>): string {
  const lines: string[] = ["# Providia admin export — SAMPLE DATA (fictional, demo build)", `# Generated for ${DEMO_TODAY}`];
  for (const s of sections) {
    lines.push("", `# ${s.title}`, s.head.map(csvCell).join(","));
    for (const r of s.rows) lines.push(r.map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function overviewCsv(state: EmailQuotaState): string {
  const q = quotaView(state);
  return toCsv([
    { title: "KPIs (last 30 days)", head: ["Metric", "Value", "Change"], rows: KPIS.map((k) => [k.label, k.value, k.delta]) },
    { title: "Sign-ups by method (daily)", head: ["Date", "Email", "Google", "Total"], rows: SIGNUP_DAYS.map((d) => [d.date, d.email, d.google, d.email + d.google]) },
    { title: "Users by country", head: ["Country", "Users"], rows: COUNTRIES.map((c) => [c.label, c.value]) },
    { title: "Funnel", head: ["Step", "People", "% of visitors"], rows: FUNNEL.map((f) => [f.label, f.value, f.pct]) },
    { title: "Education level", head: ["Level", "% of users"], rows: LEVELS.map((l) => [l.label, `${l.value}%`]) },
    {
      title: "Email & sign-in health",
      head: ["Metric", "Value"],
      rows: [["Quota used today", `${q.pct}% (${q.sent} / ${q.cap})`], ["Status", q.status], ...EMAIL_STATS.map((s) => [s.label, s.value]), ["Delayed by quota", q.delayed]],
    },
    { title: "Data quality", head: ["Check", "Value"], rows: DATA_QUALITY.map((d) => [d.label, d.value]) },
  ]);
}

export function opsCsv(): string {
  return toCsv([
    {
      title: "Editorial queue",
      head: ["Article", "Sources verified", "Facts checked", "Insight added", "Editor", "Status"],
      rows: EDITORIAL.map((e) => [e.title, e.gates.sources ? "yes" : "no", e.gates.facts ? "yes" : "no", e.gates.insight ? "yes" : "no", e.editor || "Unassigned", e.status]),
    },
    { title: "Top content (30d)", head: ["Page", "Views", "Start-application taps", "Ad revenue"], rows: TOP_CONTENT.map((t) => [t.page, t.views, t.taps ?? "—", "[₦ amount]"]) },
    { title: "Trust & safety queue", head: ["Listing / report", "Signals", "Level"], rows: TRUST_QUEUE.map((t) => [t.listing, t.signals, t.level]) },
    { title: "Consent analytics (accept rate)", head: ["Purpose", "Accept rate"], rows: CONSENT_RATES.map((c) => [c.label, `${c.value}%`]) },
    { title: "Data-subject requests", head: ["Type", "ID", "Deadline"], rows: DSRS.map((d) => [d.kind, d.id, d.due]) },
  ]);
}
