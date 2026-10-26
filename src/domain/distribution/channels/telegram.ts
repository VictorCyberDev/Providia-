import type { DistributableAsset, TelegramPayload } from "../types";
import { escapeHtml, truncate } from "./text";

/**
 * Telegram: a Bot API sendMessage payload (parse_mode HTML). <b>, bullets and one <a> link; &, < and > in text are escaped. The
 * Bot API allows 4096 characters per message; this stays at 1500 so the message reads like a message, not a page.
 */
const BUDGET = 1500;
const MAX_BULLETS = 6;

export function compileTelegram(a: DistributableAsset): TelegramPayload {
  const head = `<b>${escapeHtml(truncate(a.title, 150))}</b>`;
  const foot = `<a href="${escapeHtml(a.canonicalUrl)}">Read the full edition</a>`;
  const lines: string[] = [];
  let used = head.length + foot.length + 4;
  for (const h of a.highlights.slice(0, MAX_BULLETS)) {
    const bullet = `• ${h.url ? `<a href="${escapeHtml(h.url)}">${escapeHtml(truncate(h.text, 140))}</a>` : escapeHtml(truncate(h.text, 140))}`;
    if (used + bullet.length + 1 > BUDGET) break;
    lines.push(bullet);
    used += bullet.length + 1;
  }
  const text = [head, ...(lines.length ? ["", ...lines] : []), "", foot].join("\n");
  return { channel: "telegram", method: "sendMessage", text, parse_mode: "HTML", link_preview: false, links: [a.canonicalUrl, ...a.highlights.slice(0, lines.length).flatMap((h) => (h.url ? [h.url] : []))] };
}
