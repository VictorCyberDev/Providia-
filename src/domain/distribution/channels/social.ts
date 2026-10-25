import type { DistributableAsset, SocialPayload } from "../types";
import { SOCIAL_URL_LENGTH, socialLength, truncate } from "./text";

/**
 * Generic social: a punchy main post of at most 280 characters (a link counts 23) and an optional short thread of highlight
 * posts, each also within 280. One link per post, no hashtags by default (the field exists so the limit of two can be enforced
 * and tested), no emoji and no hype wording.
 */
export const SOCIAL_MAX = 280;
const MAX_THREAD = 3;

export function compileSocial(a: DistributableAsset): SocialPayload {
  const room = SOCIAL_MAX - SOCIAL_URL_LENGTH - 1;
  const post = `${truncate(a.title, room)} ${a.canonicalUrl}`;
  const thread: string[] = [];
  let cur: string[] = [];
  const flush = () => {
    if (cur.length) thread.push(cur.join("\n"));
    cur = [];
  };
  for (const h of a.highlights.slice(0, 9)) {
    const line = `• ${truncate(h.text, 120)}`;
    if (socialLength([...cur, line].join("\n")) > SOCIAL_MAX - SOCIAL_URL_LENGTH - 1 || cur.length >= 3) flush();
    cur.push(line);
    if (thread.length >= MAX_THREAD) break;
  }
  flush();
  const posts = thread.slice(0, MAX_THREAD);
  if (posts.length) posts[posts.length - 1] = `${posts[posts.length - 1]}\n${a.canonicalUrl}`;
  return { channel: "social", post, thread: posts, hashtags: [], links: [a.canonicalUrl] };
}
