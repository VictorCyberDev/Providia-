import { factualTokens } from "@/domain/authority/tokens";
import type { ChannelPayload, DistributableAsset } from "../types";
import { UNSUBSCRIBE_PLACEHOLDER } from "./email";
import { SOCIAL_MAX, } from "./social";
import { socialLength } from "./text";

/**
 * Channel constraint checker (M22). Returns violations; an empty list means the payload may be queued.
 * Two kinds of rule: the channel's own constraints (length, formatting, links), and the invariant shared by all channels: a
 * derivative never adds a fact. Every number, month, currency symbol and URL it contains must already be in the canonical asset
 * (title, summary, highlight lines, canonical and highlight URLs). Query strings are ignored for URLs (UTM tags are allowed).
 */
const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const normUrl = (u: string) => u.replace(/[.,;:!?]+$/, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();

function universe(a: DistributableAsset) {
  const text = [a.title, a.summary, ...a.highlights.map((h) => h.text)].join("\n");
  const urls = new Set([a.canonicalUrl, a.siteUrl, ...a.highlights.flatMap((h) => (h.url ? [h.url] : []))].map(normUrl));
  return { tokens: factualTokens(text), urls };
}

function textOf(p: ChannelPayload): string[] {
  switch (p.channel) {
    case "web": return [p.title, p.description];
    case "email": return [p.subject, p.preheader, p.text];
    case "whatsapp": return [p.body];
    case "telegram": return [p.text.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")];
    case "social": return [p.post, ...p.thread];
  }
}

export function checkPayload(a: DistributableAsset, p: ChannelPayload): string[] {
  const v: string[] = [];
  switch (p.channel) {
    case "web":
      if (p.title.length > 70) v.push("web title over 70 characters");
      if (p.description.length > 160) v.push("web description over 160 characters");
      if (!p.path.startsWith("/")) v.push("web path must be site-relative");
      break;
    case "email":
      if (!p.subject.trim() || p.subject.length > 70) v.push("email subject must be 1-70 characters");
      if (p.preheader.length > 110) v.push("email preheader over 110 characters");
      if (!p.html.includes(UNSUBSCRIBE_PLACEHOLDER) || !p.text.includes(UNSUBSCRIBE_PLACEHOLDER)) v.push("email must carry the unsubscribe placeholder in html and text");
      if (/<script/i.test(p.html)) v.push("email html must not contain script");
      if (p.html.length > 100_000) v.push("email html over 100 KB");
      if (/[A-Z]{12,}/.test(p.subject) || /!{2,}/.test(p.subject)) v.push("email subject looks like shouting");
      break;
    case "whatsapp":
      if (p.body.length > 1000) v.push("whatsapp body over 1000 characters");
      if (/<[a-z/][^>]*>/i.test(p.body)) v.push("whatsapp body must not contain HTML");
      if (/\]\(https?:/i.test(p.body)) v.push("whatsapp does not render markdown links; use a raw URL");
      if (!p.messaging.optInRequired || !p.messaging.requiresApprovedTemplate) v.push("whatsapp payload must state opt-in and template requirements");
      break;
    case "telegram": {
      if (p.text.length > 4096) v.push("telegram text over 4096 characters");
      const tags = [...p.text.matchAll(/<\/?([a-z0-9]+)[^>]*>/gi)].map((m) => m[1]!.toLowerCase());
      if (tags.some((t) => t !== "b" && t !== "a" && t !== "i")) v.push("telegram html allows only b, i and a here");
      if (/<(?![/]?(?:b|i|a)[\s>])/i.test(p.text.replace(/&lt;|&gt;/g, ""))) v.push("telegram text has an unescaped <");
      break;
    }
    case "social":
      for (const [i, s] of [p.post, ...p.thread].entries()) if (socialLength(s) > SOCIAL_MAX) v.push(`social post ${i} over ${SOCIAL_MAX} characters`);
      if (p.hashtags.length > 2) v.push("social hashtags limited to 2");
      for (const s of [p.post, ...p.thread]) if ((s.match(URL_RE) ?? []).length > 1) v.push("social post has more than one link");
      break;
  }
  // no new facts
  const u = universe(a);
  for (const t of textOf(p)) {
    for (const url of t.match(URL_RE) ?? []) {
      const n = normUrl(url);
      if (!u.urls.has(n) && n !== normUrl(UNSUBSCRIBE_PLACEHOLDER)) v.push(`${p.channel} contains a URL that is not in the canonical asset: ${n}`);
    }
    const bare = t.replace(URL_RE, " ").replace(/%%[A-Z_]+%%/g, " ");
    for (const tok of factualTokens(bare)) if (!u.tokens.has(tok)) v.push(`${p.channel} contains a fact the canonical asset does not (${tok})`);
  }
  return v;
}
