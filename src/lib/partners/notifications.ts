import { ACTIVE_PROGRAM_STATUSES, SUPPRESSIBLE_EVENTS, applicationReference, backoffSeconds, render, OWNER_EVENTS, type MailContext, type NotificationEvent, type NotificationStatus } from "@/domain/partners/notifications";
import { SITE_URL } from "@/lib/config";
import { emailOwner, sendEmailDetailed, type SendResult } from "@/lib/notify";
import { call, partnersRpc, type Rpc } from "./rpc";

/**
 * The ambassador mail worker (migration 0138). It claims due rows from public.ambassador_notifications, renders, sends through the existing
 * Brevo/Resend path, and records the outcome of every attempt. A row is only "sent" when the PROVIDER ACCEPTED the message; delivered / bounced
 * arrive later through /api/webhooks/email/*. Failure never touches the application or decision that created the obligation.
 *
 * Called from (1) the request that created the obligation, for speed, and (2) cron job partners/notifications every 5 minutes, which is the recovery path.
 */
export interface ClaimedRow {
  id: string;
  ambassador_id: string;
  event_type: NotificationEvent;
  recipient_kind: "owner" | "applicant";
  recipient_email: string | null;
  idempotency_key: string;
  payload: Record<string, unknown>;
  status: NotificationStatus;
  attempt_count: number;
  max_attempts: number;
  created_at: string;
}

export interface Report {
  claimed: number;
  sent: number;
  retryScheduled: number;
  permanentlyFailed: number;
  deferred: number;
  suppressed: number;
  /** Rank advancements the recovery sweep found (cron path only). */
  rankAdvances: number;
  results: Array<{ id: string; event: string; outcome: "sent" | "retry_scheduled" | "permanently_failed" | "deferred" | "suppressed"; error?: string | null }>;
}

export interface Deps {
  rpc: Rpc;
  loadContext: (row: ClaimedRow) => Promise<Omit<MailContext, "payload"> | null>;
  /** The sibling "approved:<id>" row, for the owner's confirmation. */
  approvalMail: (ambassadorId: string) => Promise<{ status: NotificationStatus | "missing"; lastError: string | null }>;
  send: (m: { from: string; to: string; subject: string; html: string; text: string; replyTo?: string }) => Promise<SendResult>;
  ownerEmail: () => string | undefined;
  /** Called once when a row becomes permanently failed, so the owner finds out through a channel other than the one that failed. */
  alert: (row: ClaimedRow, error: string | null) => Promise<void>;
  /** Best-effort mirror of the approval mail into the legacy ambassador_approval_invites table. */
  mirrorApproval: (row: ClaimedRow, r: SendResult, recipient: string, error: string | null) => Promise<void>;
  now: () => number;
  random: () => number;
}

const FROM_APPLICANT = () => process.env.AMBASSADOR_MAIL_FROM || "Providia <hello@providia.app>";
const FROM_OWNER = "Providia alerts <alerts@providia.app>";
/** An owner confirmation waits for the ambassador's own approval mail to finish, but never longer than this. */
const OWNER_CONFIRM_MAX_WAIT_MS = 30 * 60_000;

export async function processAmbassadorNotifications(opts: { limit?: number; ambassadorId?: string; sweep?: boolean } = {}, deps?: Deps): Promise<Report> {
  const d = deps ?? (await defaultDeps());
  const report: Report = { claimed: 0, sent: 0, retryScheduled: 0, permanentlyFailed: 0, deferred: 0, suppressed: 0, rankAdvances: 0, results: [] };
  // Recovery path only: owe the recognition email for any level the triggers missed (idempotent by key).
  if (opts.sweep) report.rankAdvances = Number((await call<number | null>(d.rpc, "ambassador_level_sweep", {}).catch(() => 0)) ?? 0);
  const rows = (await call<ClaimedRow[] | null>(d.rpc, "ambassador_notification_claim", { p_limit: opts.limit ?? 20, p_ambassador: opts.ambassadorId ?? null })) ?? [];
  report.claimed = rows.length;

  const finish = async (row: ClaimedRow, r: { ok: boolean; provider: string | null; messageId: string | null; error: string | null; retryable: boolean }) => {
    const out = await call<{ status: "sent" | "retry_scheduled" | "permanently_failed" }>(d.rpc, "ambassador_notification_finish", {
      p_id: row.id, p_ok: r.ok, p_provider: r.provider, p_message_id: r.messageId, p_error: r.error, p_retryable: r.retryable, p_retry_in_seconds: backoffSeconds(row.attempt_count, d.random),
    });
    report.results.push({ id: row.id, event: row.event_type, outcome: out.status, error: r.error });
    if (out.status === "sent") report.sent++;
    else if (out.status === "retry_scheduled") report.retryScheduled++;
    else {
      report.permanentlyFailed++;
      await d.alert(row, r.error).catch(() => undefined);
    }
    return out.status;
  };

  for (const row of rows) {
    try {
      if (row.attempt_count > row.max_attempts) { await finish(row, { ok: false, provider: null, messageId: null, error: "attempts_exhausted_after_crash", retryable: false }); continue; }
      const base = await d.loadContext(row);
      if (!base) { await finish(row, { ok: false, provider: null, messageId: null, error: "application_not_found", retryable: false }); continue; }

      const isOwner = row.recipient_kind === "owner";
      const to = isOwner ? d.ownerEmail() : row.recipient_email || base.application.email;
      if (!to) { await finish(row, { ok: false, provider: null, messageId: null, error: isOwner ? "owner_email_not_configured" : "recipient_missing", retryable: isOwner }); continue; }

      const suppress = async (reason: string) => {
        await call(d.rpc, "ambassador_notification_suppress", { p_id: row.id, p_reason: reason });
        report.suppressed++;
        report.results.push({ id: row.id, event: row.event_type, outcome: "suppressed", error: reason });
      };
      // Program updates only go to someone who is still in the programme, has not opted out, and for whom the update still applies.
      const isProgramUpdate = SUPPRESSIBLE_EVENTS.includes(row.event_type) || row.event_type === "payout_processed";
      if (isProgramUpdate && !(ACTIVE_PROGRAM_STATUSES as readonly string[]).includes(base.application.status)) { await suppress("ambassador_not_in_programme"); continue; }
      if (SUPPRESSIBLE_EVENTS.includes(row.event_type) && !(await call<boolean>(d.rpc, "ambassador_email_allowed", { p_ambassador: row.ambassador_id }))) { await suppress("recipient_opted_out"); continue; }
      if (row.event_type === "first_mission_assigned" && base.missionStatus && base.missionStatus !== "assigned") { await suppress("already_started"); continue; }
      if (row.event_type === "payout_processed" && base.payout && base.payout.status !== "paid") { await suppress("payout_not_paid"); continue; }

      const ctx: MailContext = { ...base, payload: row.payload ?? {} };
      if (row.event_type === "application_approved_owner") {
        const mail = await d.approvalMail(row.ambassador_id);
        const open = mail.status === "pending" || mail.status === "processing" || mail.status === "retry_scheduled";
        const waited = d.now() - Date.parse(row.created_at);
        if (open && waited < OWNER_CONFIRM_MAX_WAIT_MS) {
          await call(d.rpc, "ambassador_notification_defer", { p_id: row.id, p_seconds: 120 });
          report.deferred++;
          report.results.push({ id: row.id, event: row.event_type, outcome: "deferred" });
          continue;
        }
        ctx.approvalMail = mail;
      }

      const mail = render(row.event_type, ctx);
      const result = await d.send({ from: isOwner ? FROM_OWNER : FROM_APPLICANT(), to, subject: mail.subject, html: mail.html, text: mail.text, ...(isOwner ? { replyTo: base.application.email } : {}) });
      const status = await finish(row, result);
      if (row.event_type === "application_approved_ambassador") await d.mirrorApproval(row, result, to, result.ok ? null : result.error).catch(() => undefined);
      void status;
    } catch (e) {
      // Anything unexpected: record it (sanitized) and retry. The row never stays 'processing' forever either way: the claim recovers stale locks.
      await finish(row, { ok: false, provider: null, messageId: null, error: `worker_${e instanceof Error ? e.name : "error"}`.slice(0, 80), retryable: true }).catch(() => undefined);
    }
  }
  return report;
}

// ───────────────────────── production wiring ─────────────────────────
// Only allow-listed RPCs (src/lib/partners/rpc.ts): this module never touches a table.
interface DetailJson {
  id: string; userId: string; status: string; appliedAt: string; decidedAt: string | null; name: string; email: string; institution: string; country: string; role: string; program: string;
  profileUrl: string; primaryChannel: string; audienceSize: string; experience: string; motivation: string; first30Days: string;
  notifications: Array<{ event: string; status: NotificationStatus; lastError: string | null }>;
  provisioning: { provisioned: boolean; checks?: Array<{ key: string; ok: boolean; required: boolean }> };
}

export async function defaultDeps(rpcOverride?: Rpc): Promise<Deps> {
  const rpc = rpcOverride ?? (await partnersRpc());
  const detail = (id: string) => call<DetailJson>(rpc, "ambassador_admin_detail", { p_id: id });
  return {
    rpc,
    loadContext: (row) => loadContext(rpc, row, detail),
    approvalMail: async (id) => {
      const n = (await detail(id)).notifications.find((x) => x.event === "application_approved_ambassador");
      return n ? { status: n.status, lastError: n.lastError } : { status: "missing", lastError: null };
    },
    // AMBASSADOR_MAIL_PROVIDER=resend moves ONLY these emails to Resend (and its signed delivery webhook); all other transactional mail is untouched.
    send: (m) => sendEmailDetailed(m, { provider: process.env.AMBASSADOR_MAIL_PROVIDER }),
    ownerEmail: () => process.env.OWNER_EMAIL?.trim() || undefined,
    alert: (row, error) => alertOwner(rpc, row, error),
    mirrorApproval: async (row, r, recipient, error) => {
      await call(rpc, "ambassador_approval_invite_record", { p_ambassador: row.ambassador_id, p_recipient: recipient, p_ok: r.ok, p_error: error });
    },
    now: () => Date.now(),
    random: Math.random,
  };
}

export function workspaceUrl(): string {
  return (process.env.AMBASSADOR_WORKSPACE_URL || `${SITE_URL}/partners/ambassador`).replace(/\/$/, "");
}

async function loadContext(rpc: Rpc, row: ClaimedRow, detail: (id: string) => Promise<DetailJson>): Promise<Omit<MailContext, "payload"> | null> {
  const a = await detail(row.ambassador_id).catch((e) => {
    if (e instanceof Error && /partners:not_found/.test(e.message)) return null;
    throw e;
  });
  if (!a) return null;
  let level: string | undefined;
  let firstMission: string | undefined;
  let provisioned: boolean | undefined;
  let provisioningFailures: string[] | undefined;
  let missionStatus: string | undefined;
  let payout: MailContext["payout"];
  if (row.event_type === "first_mission_assigned") {
    const profile = await call<{ missions?: Array<{ id?: string; status?: string }> }>(rpc, "ambassador_program_profile", { p_user: a.userId }).catch(() => null);
    const mid = typeof row.payload?.missionId === "string" ? row.payload.missionId : "";
    missionStatus = profile?.missions?.find((m) => m.id === mid)?.status;
  }
  if (row.event_type === "payout_processed") {
    const pid = typeof row.payload?.payoutId === "string" ? row.payload.payoutId : "";
    const p = pid ? await call<{ amountMinor: number; currency: string; transferReference: string | null; paidAt: string | null; rows: number; status: string } | null>(rpc, "ambassador_payout_summary", { p_payout: pid }).catch(() => null) : null;
    payout = p ?? undefined;
  }
  if (row.event_type === "application_approved_ambassador" || row.event_type === "application_approved_owner") {
    provisioned = Boolean(a.provisioning?.provisioned);
    provisioningFailures = (a.provisioning?.checks ?? []).filter((c) => c.required && !c.ok).map((c) => c.key);
    const profile = await call<{ currentLevel?: { name?: string }; missions?: Array<{ name?: string; status?: string }> }>(rpc, "ambassador_program_profile", { p_user: a.userId }).catch(() => null);
    level = profile?.currentLevel?.name;
    firstMission = profile?.missions?.find((m) => m.status === "assigned" || m.status === "in_progress")?.name;
  }
  return {
    siteUrl: SITE_URL,
    workspaceUrl: workspaceUrl(),
    supportEmail: process.env.AMBASSADOR_SUPPORT_EMAIL || "hello@providia.app",
    application: {
      id: a.id, name: a.name, email: a.email, institution: a.institution, country: a.country, role: a.role, program: a.program, profileUrl: a.profileUrl,
      primaryChannel: a.primaryChannel, audienceSize: a.audienceSize, experience: a.experience, motivation: a.motivation, first30Days: a.first30Days,
      status: a.status, appliedAt: a.appliedAt, decidedAt: a.decidedAt,
    },
    level,
    firstMission,
    provisioned,
    provisioningFailures,
    missionStatus,
    payout,
  };
}

/** A permanently failed mail must never be silent. The admin-queue item is durable (written by the database); the email to the owner is a bonus and may be the very thing that is broken. */
async function alertOwner(rpc: Rpc, row: ClaimedRow, error: string | null): Promise<void> {
  const first = await call<boolean>(rpc, "ambassador_notification_alert", { p_id: row.id, p_error: error });
  if (!first) return;
  if (error === "owner_email_not_configured" && OWNER_EVENTS.includes(row.event_type)) return;
  await emailOwner(`Ambassador email failed — application ${applicationReference(row.ambassador_id)}`, [["Event", row.event_type], ["Application", `${SITE_URL}/admin/people/ambassadors/${row.ambassador_id}`], ["Last error", error]]).catch(() => false);
}

/** Fast path for request handlers: process the notifications of ONE ambassador, never throw. The cron job recovers anything this misses. */
export async function processNow(ambassadorId: string): Promise<Report | null> {
  try {
    return await processAmbassadorNotifications({ ambassadorId, limit: 10 });
  } catch (e) {
    console.error("ambassador notifications: fast path failed", e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return null;
  }
}
