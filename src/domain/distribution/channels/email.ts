import type { DistributableAsset, EmailPayload } from "../types";
import { escapeHtml, truncate, withUtm } from "./text";

/**
 * Email: a short, warm digest with a scannable list and one clear button. Subject at most 70 characters, preheader at most 110,
 * at most 7 list items, one call to action, an unsubscribe placeholder in both parts (replaced per recipient at send time).
 * Gated by the weekly-digest consent: the unsubscribe link and the account setting are the same ones reminders.ts uses.
 */
export const UNSUBSCRIBE_PLACEHOLDER = "%%UNSUBSCRIBE_URL%%";
const MAX_ITEMS = 7;

export function compileEmail(a: DistributableAsset): EmailPayload {
  const cta = withUtm(a.canonicalUrl, "email", "today");
  const items = a.highlights.slice(0, MAX_ITEMS);
  const intro = a.kind === "edition" ? "Here is today's edition from Providia." : "Here is an update from Providia.";
  const rows = items
    .map((h) => (h.url ? `<li style="margin:0 0 8px"><a href="${escapeHtml(h.url)}" style="color:#0b5d3b;text-decoration:none">${escapeHtml(h.text)}</a></li>` : `<li style="margin:0 0 8px">${escapeHtml(h.text)}</li>`))
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5f7">
<div style="max-width:560px;margin:0 auto;padding:24px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1f2328">
<p style="margin:0 0 16px;font-weight:700;font-size:18px;color:#0b5d3b">Providia</p>
<div style="background:#fff;border-radius:12px;padding:20px;font-size:15px;line-height:22px">
<h1 style="margin:0 0 8px;font-size:20px;line-height:26px">${escapeHtml(a.title)}</h1>
<p style="margin:0 0 12px;color:#4b5563">${escapeHtml(intro)}</p>
<p style="margin:0 0 12px">${escapeHtml(a.summary)}</p>
${rows ? `<ul style="margin:0 0 16px;padding-left:20px">${rows}</ul>` : ""}
<p style="margin:16px 0"><a href="${escapeHtml(cta)}" style="display:inline-block;background:#0b5d3b;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">Read the full edition</a></p>
</div>
<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#6b7280">You get this because you turned on the weekly digest in Providia.<br>
<a href="${UNSUBSCRIBE_PLACEHOLDER}" style="color:#6b7280">Unsubscribe</a></p>
</div></body></html>`;
  const text = [a.title, "", intro, "", a.summary, "", ...items.map((h) => `- ${h.text}${h.url ? ` ${h.url}` : ""}`), "", `Read the full edition: ${cta}`, "", "You get this because you turned on the weekly digest in Providia.", `Unsubscribe: ${UNSUBSCRIBE_PLACEHOLDER}`].join("\n");
  const links = [cta, ...items.flatMap((h) => (h.url ? [h.url] : []))];
  return { channel: "email", subject: truncate(a.title, 70), preheader: truncate(a.summary, 110), html, text, consentKind: "digest", links };
}
