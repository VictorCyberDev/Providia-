import { createHmac, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { SITE_URL } from "@/lib/config";
import { sendEmail } from "@/lib/notify";
import { getOpportunities, getOpportunity, type Opportunity } from "@/data";
import { assessMatch, intelProfileOf } from "@/lib/intel";
import type { State } from "@/lib/store";

/**
 * Deadline reminders and the weekly new-matches digest, sent by the daily job. Server only.
 *   reminders: one email listing every saved or in-progress deadline that just crossed a reminder point
 *              (Free: 7 and 2 days before; Plus: 14, 7, 2 and 1 day before). Each point is sent once.
 *   digest:    Mondays. The best new matches for the profile that haven't been emailed before
 *              (Free: top 3; Plus: top 8).
 * Lifecycle is also a signed unsubscribe kind; its actual delivery is handled by the durable lifecycle queue worker.
 */
export type EmailKind = "reminders" | "digest" | "lifecycle";

const FROM = "Providia <reminders@providia.app>";
const FREE_POINTS = [7, 2];
const PLUS_POINTS = [14, 7, 2, 1];
const DAY = 86_400_000;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const dayNo = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const kindName = (kind: EmailKind) => kind === "digest" ? "the weekly digest" : kind === "lifecycle" ? "lifecycle messages" : "deadline reminders";

function sign(uid: string, kind: EmailKind): string {
  const secret = process.env.CRON_SECRET ?? "";
  return createHmac("sha256", secret).update(`unsub:${uid}:${kind}`).digest("base64url").slice(0, 32);
}

export function unsubscribeUrl(uid: string, kind: EmailKind): string {
  return `${SITE_URL}/unsubscribe?u=${uid}&k=${kind}&t=${sign(uid, kind)}`;
}

export function validUnsubscribe(uid: string, kind: string, token: string): kind is EmailKind {
  if (!process.env.CRON_SECRET || (kind !== "reminders" && kind !== "digest" && kind !== "lifecycle") || !/^[0-9a-f-]{36}$/.test(uid)) return false;
  const want = Buffer.from(sign(uid, kind));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export async function unsubscribe(uid: string, kind: EmailKind): Promise<boolean> {
  const { error } = await adminDb().from("email_optouts").upsert({ user_id: uid, kind, at: new Date().toISOString() });
  return !error;
}

/** Which reminder point a deadline `left` days away falls in, or null when none applies. */
export function reminderPoint(left: number, plus: boolean): number | null {
  if (left < 0) return null;
  const points = (plus ? PLUS_POINTS : FREE_POINTS).filter((p) => left <= p);
  return points.length ? Math.min(...points) : null;
}

function layout(title: string, intro: string, rows: string, uid: string, kind: EmailKind, footer: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7">
<div style="max-width:560px;margin:0 auto;padding:24px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1f2328">
<p style="margin:0 0 16px;font-weight:700;font-size:18px;color:#0b5d3b">Providia</p>
<div style="background:#fff;border-radius:12px;padding:20px">
<h1 style="margin:0 0 8px;font-size:20px;line-height:26px">${esc(title)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#4b5563">${esc(intro)}</p>
${rows}
</div>
<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#6b7280">${footer}<br>
<a href="${unsubscribeUrl(uid, kind)}" style="color:#6b7280">Unsubscribe from ${kindName(kind)}</a> · <a href="${SITE_URL}/app/me/notifications" style="color:#6b7280">Email settings</a></p>
</div></body></html>`;
}

function row(o: Opportunity, line: string): string {
  return `<a href="${SITE_URL}/app/s/${encodeURIComponent(o.slug)}" style="display:block;text-decoration:none;color:inherit;border-top:1px solid #e5e7eb;padding:12px 0">
<span style="display:block;font-size:15px;font-weight:600;line-height:21px;color:#111827">${esc(o.title)}</span>
<span style="display:block;font-size:13px;line-height:19px;color:#4b5563">${esc(line)}</span></a>`;
}

const fmtDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const inDays = (n: number) => (n === 0 ? "closes today" : n === 1 ? "closes tomorrow" : `closes in ${n} days`);

const send = (to: string, subject: string, html: string, uid: string, kind: EmailKind) =>
  sendEmail({ from: FROM, to, subject, html, headers: { "List-Unsubscribe": `<${unsubscribeUrl(uid, kind).replace("/unsubscribe?", "/api/unsubscribe?")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });

interface Person {
  uid: string;
  email: string;
  name: string;
  plus: boolean;
  state: Partial<State>;
  sent: Set<string>;
  optouts: Map<EmailKind, number>;
}

/** On only when the consent is on and wasn't turned off by an unsubscribe link after it was last turned on. */
function wants(p: Person, kind: EmailKind): boolean {
  if (kind === "lifecycle") return false;
  const c = p.state.consents?.[kind];
  if (!c?.on) return false;
  const out = p.optouts.get(kind);
  return !out || (c.since ?? 0) > out;
}

function dueReminders(p: Person, today: number) {
  const ids = new Set<string>([...(p.state.saved ?? []), ...(p.state.applications ?? []).filter((a) => a.status === "saved" || a.status === "in-progress").map((a) => a.oppId)]);
  const due: Array<{ o: Opportunity; left: number; key: string }> = [];
  for (const id of ids) {
    const o = getOpportunity(id);
    if (!o?.deadline) continue;
    const left = dayNo(o.deadline) - today;
    const point = reminderPoint(left, p.plus);
    if (point === null) continue;
    const key = `deadline${point}:${o.slug}`;
    if (!p.sent.has(key)) due.push({ o, left, key });
  }
  return due.sort((a, b) => a.left - b.left);
}

function newMatches(p: Person, today: number) {
  const prof = p.state.profile;
  if (!prof) return [];
  const skip = new Set([...(p.state.saved ?? []), ...(p.state.hidden ?? []), ...(p.state.applications ?? []).map((a) => a.oppId)]);
  const ip = intelProfileOf({ ...prof, fields: prof.fields ?? [] }, p.state.consents?.personalise?.on === true);
  return getOpportunities()
    .filter((o) => o.trust !== "warning" && !skip.has(o.slug) && !p.sent.has(`digest:${o.slug}`) && dayNo(o.deadline) - today >= 5)
    .map((o) => ({ o, m: assessMatch(o, ip) }))
    .filter(({ m }) => m.eligibility.state !== "not-eligible" && m.score !== null && m.score >= 60)
    .map(({ o, m }) => ({ o, score: m.score as number }))
    .sort((a, b) => b.score - a.score)
    .slice(0, p.plus ? 8 : 3);
}

async function people(): Promise<Person[]> {
  const db = adminDb();
  const out: Person[] = [];
  const emails = new Map<string, { email: string; confirmed: boolean }>();
  for (let page = 1; page < 50; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    for (const u of data?.users ?? []) if (u.email) emails.set(u.id, { email: u.email, confirmed: !!u.email_confirmed_at });
    if ((data?.users.length ?? 0) < 1000) break;
  }
  const [{ data: states }, { data: profiles }, { data: logs }, { data: optouts }, { data: deleting }] = await Promise.all([
    db.from("user_state").select("user_id, state"),
    db.from("profiles").select("id, full_name, plan, plus_until, paid_until"),
    db.from("email_log").select("user_id, key").gt("sent_at", new Date(Date.now() - 400 * DAY).toISOString()),
    db.from("email_optouts").select("user_id, kind, at"),
    db.from("account_deletions").select("user_id"),
  ]);
  const gone = new Set((deleting ?? []).map((d) => d.user_id as string));
  for (const s of states ?? []) {
    const uid = s.user_id as string;
    const who = emails.get(uid);
    if (!who?.confirmed || gone.has(uid)) continue;
    const prof = (profiles ?? []).find((x) => x.id === uid);
    const plus = (prof?.plan === "plus" && (!prof.plus_until || Date.parse(prof.plus_until) > Date.now())) || Boolean(prof?.paid_until && Date.parse(prof.paid_until) > Date.now());
    out.push({
      uid,
      email: who.email,
      name: (prof?.full_name as string) || "",
      plus,
      state: s.state as Partial<State>,
      sent: new Set((logs ?? []).filter((l) => l.user_id === uid).map((l) => l.key as string)),
      optouts: new Map((optouts ?? []).filter((o) => o.user_id === uid).map((o) => [o.kind as EmailKind, Date.parse(o.at as string)])),
    });
  }
  return out;
}

/** The daily run. Digest goes out on Mondays (UTC) unless `forceDigest`. */
export async function sendReminderEmails(opts: { forceDigest?: boolean; deadlineMs?: number } = {}) {
  const stop = Date.now() + (opts.deadlineMs ?? 120_000);
  const today = Math.floor(Date.now() / DAY);
  const digestDay = opts.forceDigest || new Date().getUTCDay() === 1;
  const db = adminDb();
  const result = { people: 0, reminders: 0, digests: 0, failed: 0 };
  for (const p of await people()) {
    if (Date.now() > stop) break;
    result.people++;
    const first = p.name.split(" ")[0] || "there";
    const footer = `You get this because ${p.plus ? "you're on Providia Plus and " : ""}you turned it on in Providia.`;

    if (wants(p, "reminders")) {
      const due = dueReminders(p, today);
      if (due.length) {
        const soonest = due[0]!;
        const subject = due.length === 1 ? `${soonest.o.shortTitle || soonest.o.title} ${inDays(soonest.left)}` : `${due.length} of your deadlines are coming up`;
        const rows = due.map(({ o, left }) => row(o, `${inDays(left)} · ${fmtDate(o.deadline)}${o.deadlineNote ? ` (${o.deadlineNote})` : ""}`)).join("");
        const html = layout(`Hi ${first}, deadlines are close`, "Finish these while there's still time. Your drafts and documents are waiting in Providia.", rows, p.uid, "reminders", footer);
        if (await send(p.email, subject, html, p.uid, "reminders")) {
          await db.from("email_log").upsert(due.map((d) => ({ user_id: p.uid, key: d.key })));
          result.reminders++;
        } else result.failed++;
      }
    }

    if (digestDay && wants(p, "digest")) {
      const matches = newMatches(p, today);
      if (matches.length) {
        const rows = matches.map(({ o, score }) => row(o, `${score}% match · ${o.amountText} · closes ${fmtDate(o.deadline)}`)).join("");
        const more = p.plus ? "" : `<p style="margin:12px 0 0;font-size:13px;color:#4b5563">Plus members get up to 8 matches a week and extra reminders 14 days and 1 day before deadlines. <a href="${SITE_URL}/app/plan" style="color:#0b5d3b">See Plus</a></p>`;
        const html = layout(`New matches for you this week`, `Picked for your profile${p.state.profile?.course ? ` (${p.state.profile.course})` : ""}. Each one was checked on its official page.`, rows + more, p.uid, "digest", footer);
        if (await send(p.email, `${matches.length} new scholarship${matches.length === 1 ? "" : "s"} that fit you`, html, p.uid, "digest")) {
          await db.from("email_log").upsert(matches.map((m) => ({ user_id: p.uid, key: `digest:${m.o.slug}` })));
          result.digests++;
        } else result.failed++;
      }
    }
  }
  return result;
}
