import type { DistributableAsset, WhatsAppPayload } from "../types";
import { truncate } from "./text";

/**
 * WhatsApp: short, direct, plain text. *bold* title, up to 5 bullet lines, one raw link. No HTML, no markdown links, at most 1000
 * characters (the template body limit is 1024; this stays under it). WhatsApp only allows business-initiated messages to people who
 * opted in, using a pre-approved template, so the payload says so; it is a ready-to-send candidate, never sent from this repo.
 */
const MAX_BODY = 1000;
const MAX_BULLETS = 5;

export function compileWhatsApp(a: DistributableAsset): WhatsAppPayload {
  const head = `*${truncate(a.title, 120).replace(/\*/g, "")}*`;
  const foot = `Full edition: ${a.canonicalUrl}`;
  const lines: string[] = [];
  let used = head.length + 2 + foot.length + 2;
  for (const h of a.highlights.slice(0, MAX_BULLETS)) {
    const bullet = `• ${truncate(h.text, 140)}`;
    if (used + bullet.length + 1 > MAX_BODY) break;
    lines.push(bullet);
    used += bullet.length + 1;
  }
  const body = [head, ...(lines.length ? ["", ...lines] : []), "", foot].join("\n");
  return { channel: "whatsapp", body, messaging: { optInRequired: true, requiresApprovedTemplate: true }, links: [a.canonicalUrl] };
}
