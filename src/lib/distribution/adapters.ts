import { emailDecision, type RecipientFacts } from "@/domain/distribution/optout";
import { UNSUBSCRIBE_PLACEHOLDER } from "@/domain/distribution/channels/email";
import type { AdapterStatus, Channel, ChannelAdapter, ClaimedJob, DeliveryOutcome } from "@/domain/distribution/types";
import type { DistributionStore } from "./store";

/**
 * Delivery adapters (M22). Honesty rules:
 *  - `web`      is real: the canonical page is live once its version is published; the adapter confirms that in the database.
 *  - `email`    is real, on the repo's existing infrastructure (sendEmail in src/lib/notify.ts: Brevo, or Resend), and honours the
 *               weekly-digest consent and email_optouts through emailDecision, the same rule reminders.ts applies. With no mail
 *               provider key configured it EXPORTS instead of failing, and says what is missing.
 *  - `telegram` is real only when a bot token and chat id are configured (Telegram Bot API sendMessage); otherwise it exports.
 *  - `whatsapp` and `social` have no provider connected: they EXPORT ready-to-send payloads and say "adapter not connected: needs ...".
 *    Nothing is ever recorded as sent unless a provider accepted it.
 */
export const NOT_CONNECTED = (needs: string) => `adapter not connected: needs ${needs}`;

// ───────────────────────── export-only (no provider connected) ─────────────────────────
export function exportAdapter(channel: Channel, needs: string): ChannelAdapter {
  const note = NOT_CONNECTED(needs);
  return {
    channel,
    status: (): AdapterStatus => ({ connected: false, note }),
    async deliver(): Promise<DeliveryOutcome> {
      return { kind: "exported", note, metrics: { channel, exported: true } };
    },
  };
}

// ───────────────────────── web ─────────────────────────
export function webAdapter(store: DistributionStore): ChannelAdapter {
  return {
    channel: "web",
    status: () => ({ connected: true, note: null }),
    async deliver(job: ClaimedJob): Promise<DeliveryOutcome> {
      if (job.payload.channel !== "web") return { kind: "failed", error: "payload is not a web payload" };
      let live: boolean;
      try {
        live = await store.isVersionPublished(job.contentVersionId);
      } catch {
        return { kind: "retry", error: "could not read the content version" };
      }
      // The page route serves the published version of this asset: if the version is published, the page is live.
      return live ? { kind: "sent", externalId: job.payload.path, metrics: { canonicalUrl: job.payload.canonicalUrl } } : { kind: "failed", error: "the content version is not published, so there is nothing to publish" };
    },
  };
}

// ───────────────────────── telegram ─────────────────────────
export interface TelegramDeps {
  token: string | undefined;
  chatId: string | undefined;
  fetch: typeof fetch;
}
const TELEGRAM_NEEDS = "a Telegram bot token (TELEGRAM_BOT_TOKEN) and a chat id (TELEGRAM_CHAT_ID)";

/** Telegram Bot API `sendMessage` (https://core.telegram.org/bots/api#sendmessage). Disabled without token and chat id. */
export function telegramAdapter(d: TelegramDeps): ChannelAdapter {
  const configured = Boolean(d.token && d.chatId && /^\d+:[A-Za-z0-9_-]{20,}$/.test(d.token));
  return {
    channel: "telegram",
    status: () => (configured ? { connected: true, note: null } : { connected: false, note: NOT_CONNECTED(TELEGRAM_NEEDS) }),
    async deliver(job: ClaimedJob): Promise<DeliveryOutcome> {
      if (job.payload.channel !== "telegram") return { kind: "failed", error: "payload is not a telegram payload" };
      if (!configured) return { kind: "exported", note: NOT_CONNECTED(TELEGRAM_NEEDS), metrics: { channel: "telegram", exported: true } };
      let res: Response;
      try {
        res = await d.fetch(`https://api.telegram.org/bot${d.token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: d.chatId, text: job.payload.text, parse_mode: job.payload.parse_mode, link_preview_options: { is_disabled: !job.payload.link_preview } }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        return { kind: "retry", error: "telegram request failed (network or timeout)" };
      }
      if (res.status === 429 || res.status >= 500) return { kind: "retry", error: `telegram answered ${res.status}` };
      const body = (await res.json().catch(() => null)) as { ok?: boolean; result?: { message_id?: number }; description?: string } | null;
      if (res.ok && body?.ok && typeof body.result?.message_id === "number") return { kind: "sent", externalId: String(body.result.message_id) };
      return { kind: "failed", error: `telegram refused the message (${res.status}${body?.description ? `: ${body.description.slice(0, 120)}` : ""})` };
    },
  };
}

// ───────────────────────── email ─────────────────────────
export interface EmailRecipient {
  uid: string;
  email: string;
  facts: RecipientFacts;
}
export interface EmailDeps {
  store: DistributionStore;
  /** True when a mail provider key is configured (BREVO_API_KEY or RESEND_API_KEY). */
  configured: () => boolean;
  recipients: () => Promise<EmailRecipient[]>;
  /** sendEmail from src/lib/notify.ts: resolves true when the provider accepted the message. */
  send: (m: { to: string; subject: string; html: string; headers: Record<string, string> }) => Promise<boolean>;
  unsubscribeUrl: (uid: string) => string;
  now?: () => number;
  /** Stop starting new sends after this long; the rest are picked up by the retry (reservations are per recipient). */
  budgetMs?: number;
}
const EMAIL_NEEDS = "a mail provider key (BREVO_API_KEY or RESEND_API_KEY)";

export function emailAdapter(d: EmailDeps): ChannelAdapter {
  const now = d.now ?? Date.now;
  return {
    channel: "email",
    status: () => (d.configured() ? { connected: true, note: null } : { connected: false, note: NOT_CONNECTED(EMAIL_NEEDS) }),
    async deliver(job: ClaimedJob): Promise<DeliveryOutcome> {
      const p = job.payload;
      if (p.channel !== "email") return { kind: "failed", error: "payload is not an email payload" };
      if (!d.configured()) return { kind: "exported", note: NOT_CONNECTED(EMAIL_NEEDS), metrics: { channel: "email", exported: true } };
      const stop = now() + (d.budgetMs ?? 200_000);
      let people: EmailRecipient[];
      try {
        people = await d.recipients();
      } catch {
        return { kind: "retry", error: "could not load recipients" };
      }
      let sentNow = 0, skippedNow = 0, failedNow = 0, notAttempted = 0;
      for (const r of people) {
        if (now() > stop) {
          notAttempted++;
          continue;
        }
        const decision = emailDecision(r.facts);
        if (!decision.send) {
          // Never reserved for sending; recorded so the audit shows why, and so a retry does not reconsider them.
          if (await d.store.reserveDelivery(job.id, r.uid)) {
            await d.store.markDelivery(job.id, r.uid, "skipped", decision.reason);
            skippedNow++;
          }
          continue;
        }
        if (!(await d.store.reserveDelivery(job.id, r.uid))) continue; // already sent, skipped, or in flight: never twice
        const unsub = d.unsubscribeUrl(r.uid);
        const html = p.html.split(UNSUBSCRIBE_PLACEHOLDER).join(unsub);
        let ok = false;
        try {
          ok = await d.send({ to: r.email, subject: p.subject, html, headers: { "List-Unsubscribe": `<${unsub.replace("/unsubscribe?", "/api/unsubscribe?")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
        } catch {
          ok = false;
        }
        await d.store.markDelivery(job.id, r.uid, ok ? "sent" : "failed", ok ? null : "provider did not accept the message");
        if (ok) sentNow++;
        else failedNow++;
      }
      if (failedNow > 0 || notAttempted > 0) return { kind: "retry", error: `${failedNow} not accepted by the provider, ${notAttempted} not attempted yet; ${sentNow} sent in this attempt` };
      const c = await d.store.deliveryCounts(job.id);
      if (c.sent > 0) return { kind: "sent", externalId: null, metrics: { sent: c.sent, skipped: c.skipped, reservedUnknown: c.reserved } };
      return { kind: "skipped", reason: skippedNow > 0 || c.skipped > 0 ? "no recipient is eligible: consent off, unsubscribed or unconfirmed" : "no recipients" };
    },
  };
}
