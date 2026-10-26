import { createHash } from "node:crypto";
import type { DiscoveryEntity, EntityIndex } from "./entities";
import type { LiveSwitch } from "./flags";

/**
 * IndexNow (https://www.indexnow.org/documentation): tells participating search engines (Bing, Yandex, Naver, Seznam,
 * Yep and others that join the protocol) that URLs were added or changed. It does NOT notify Google, which does not
 * participate; Google discovers Providia through the sitemap. Submission is a hint, not a guarantee of indexing.
 *
 * Idempotency and dedup: a URL is submitted only when its meaningful-content hash differs from the last hash recorded
 * as successfully submitted. A hash is recorded only after the endpoint answers 200/202, so a failed batch is retried
 * on the next run and a repeated run submits nothing. Only entities with their own page, in a live type, whose page asks to be
 * indexed are eligible (a noindex page is never submitted). Every type with an own page is covered, so a changed course, lesson,
 * learning path, career, skill, newsroom item, archived edition or index page is resubmitted when what a searcher sees changes.
 */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/IndexNow";
export const INDEXNOW_MAX_URLS = 10_000;
/** Spec: 8 to 128 characters, a-z A-Z 0-9 and "-". */
export const INDEXNOW_KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;

export const validIndexNowKey = (key: string | undefined | null): key is string => Boolean(key && INDEXNOW_KEY_PATTERN.test(key));

/** Key file URL is at the site root, which the spec requires for it to cover every URL on the host. */
export const keyLocation = (siteUrl: string, key: string) => `${siteUrl}/${key}.txt`;

/**
 * Hash of what makes a page meaningfully different to a searcher: text, recorded dates, attributes (a cycle closing is a real
 * change; a course version, lesson count or path step count changing is one too) and relationships (a path gaining a step, a
 * skill gaining a course). Ordering is normalised. Timestamps of the evaluation (the build, the run) are never part of it.
 */
export function contentHash(e: DiscoveryEntity): string {
  const stable = {
    t: e.title,
    s: e.summary,
    u: e.updatedAt,
    i: e.indexable,
    a: Object.keys(e.attributes).sort().map((k) => [k, e.attributes[k]]),
    r: e.relationships.map((r) => `${r.rel}>${r.target.id}`).sort(),
  };
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex").slice(0, 32);
}

export interface SubmissionStore {
  /** Last successfully submitted hash for each URL. */
  lastHashes(urls: string[]): Promise<Map<string, string>>;
  record(rows: Array<{ url: string; hash: string }>, submittedAt: string): Promise<void>;
}

export function planSubmission(index: EntityIndex, isLive: LiveSwitch, known: Map<string, string>): Array<{ url: string; hash: string }> {
  const seen = new Set<string>();
  const out: Array<{ url: string; hash: string }> = [];
  for (const e of index.entities) {
    if (!e.hasOwnPage || !e.indexable || !isLive(e) || seen.has(e.canonicalUrl)) continue;
    seen.add(e.canonicalUrl);
    const hash = contentHash(e);
    if (known.get(e.canonicalUrl) !== hash) out.push({ url: e.canonicalUrl, hash });
  }
  return out.sort((a, b) => a.url.localeCompare(b.url));
}

export interface SubmitResult {
  status: "submitted" | "nothing_to_submit" | "not_configured" | "failed";
  planned: number;
  submitted: number;
  batches: number;
  detail?: string;
}

export async function submitIndexNow(args: {
  index: EntityIndex;
  isLive: LiveSwitch;
  store: SubmissionStore;
  key: string | undefined;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}): Promise<SubmitResult> {
  const { index, isLive, store, key } = args;
  if (!validIndexNowKey(key)) return { status: "not_configured", planned: 0, submitted: 0, batches: 0, detail: "INDEXNOW_KEY is missing or invalid" };
  const host = new URL(index.siteUrl).host;
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(host)) return { status: "not_configured", planned: 0, submitted: 0, batches: 0, detail: "site URL is not a public host" };
  const eligible = index.entities.filter((e) => e.hasOwnPage && e.indexable && isLive(e)).map((e) => e.canonicalUrl);
  const known = await store.lastHashes([...new Set(eligible)]);
  const plan = planSubmission(index, isLive, known);
  if (!plan.length) return { status: "nothing_to_submit", planned: 0, submitted: 0, batches: 0 };
  const doFetch = args.fetchImpl ?? fetch;
  let submitted = 0;
  let batches = 0;
  for (let i = 0; i < plan.length; i += INDEXNOW_MAX_URLS) {
    const batch = plan.slice(i, i + INDEXNOW_MAX_URLS);
    const response = await doFetch(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: keyLocation(index.siteUrl, key), urlList: batch.map((b) => b.url) }),
    }).catch(() => null);
    if (!response || (response.status !== 200 && response.status !== 202)) {
      return { status: "failed", planned: plan.length, submitted, batches, detail: `IndexNow answered ${response?.status ?? "no response"}; will retry next run` };
    }
    await store.record(batch, (args.now?.() ?? new Date()).toISOString());
    submitted += batch.length;
    batches += 1;
  }
  return { status: "submitted", planned: plan.length, submitted, batches };
}

/** In-memory store for tests and for environments without a database. */
export function memoryStore(initial: Record<string, string> = {}): SubmissionStore & { rows: Map<string, string> } {
  const rows = new Map(Object.entries(initial));
  return {
    rows,
    async lastHashes(urls) { return new Map(urls.filter((u) => rows.has(u)).map((u) => [u, rows.get(u)!])); },
    async record(batch) { for (const r of batch) rows.set(r.url, r.hash); },
  };
}
