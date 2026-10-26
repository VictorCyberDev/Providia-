import { adminDb } from "@/lib/collector/db";
import { sendEmail } from "@/lib/notify";
import { unsubscribeUrl } from "@/lib/reminders";
import type { Channel, ChannelAdapter } from "@/domain/distribution/types";
import { emailAdapter, exportAdapter, telegramAdapter, webAdapter } from "./adapters";
import { loadDigestRecipients } from "./recipients";
import { supabaseStore, type DistributionStore } from "./store";

/** Production wiring (server only). Which channel is live is decided by the environment, and reported honestly by `status()`. */
export const FROM = "Providia Today <reminders@providia.app>";

export function productionStore(): DistributionStore {
  return supabaseStore(adminDb() as unknown as Parameters<typeof supabaseStore>[0]);
}

export function productionAdapters(store: DistributionStore = productionStore()): Record<Channel, ChannelAdapter> {
  return {
    web: webAdapter(store),
    email: emailAdapter({
      store,
      configured: () => Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY),
      recipients: loadDigestRecipients,
      send: (m) => sendEmail({ from: FROM, to: m.to, subject: m.subject, html: m.html, headers: m.headers }),
      unsubscribeUrl: (uid) => unsubscribeUrl(uid, "digest"),
    }),
    telegram: telegramAdapter({ token: process.env.TELEGRAM_BOT_TOKEN, chatId: process.env.TELEGRAM_CHAT_ID, fetch }),
    whatsapp: exportAdapter("whatsapp", "WhatsApp Business Platform credentials and an approved message template"),
    social: exportAdapter("social", "a connected social network account and its API credentials"),
  };
}
