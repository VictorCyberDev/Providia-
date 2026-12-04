import { OPPORTUNITIES } from "@/data/opportunities";
import { adminDb } from "./db";
import { groqJSON, groqSearchJSON, RateLimited } from "./groq";
import { FEEDS, PRIORITY_TITLE, SEARCHES, SKIP_TITLE } from "./sources";
import { feedItems, fetchPage, hostOf, htmlToText, officialKey, outboundLinks, titleKey } from "./web";

/**
 * The opportunity collector.
 *  discover(): read opportunity-site feeds and queue new posts.
 *  processQueue(): for each queued post, find the official page, confirm the details THERE, and save a listing.
 *  expire() / publish(): retire closed listings; rebuild the site when listings changed.
 * Aggregator posts are only leads: nothing is published unless the official page confirms it's open,
 * free to apply, open to Nigerians, with a deadline at least two days away.
 */

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const AGGREGATORS = new Set([
  ...FEEDS.map((f) => f.source),
  "icanstudent.com", "linkedin.com", "worldscholarshipforum.com", "scholarshipset.com", "scholarshipsads.com", "scholarshiproar.com", "afterschoolafrica.com",
  "opportunitiesforafricans.com", "fundsforngos.org", "youthop.com", "scholars4dev.com", "myschoolgist.com", "facebook.com", "x.com", "twitter.com", "t.me", "instagram.com",
]);
const isAggregator = (url: string) => {
  const h = hostOf(url);
  return !h || [...AGGREGATORS].some((a) => h === a || h.endsWith(`.${a}`));
};

/* ---------------- discover ---------------- */

export async function discover(): Promise<{ queued: number; seen: number; errors: string[] }> {
  const db = adminDb();
  const errors: string[] = [];
  const found: Array<{ url: string; source: string; title: string; published_at: string | null; official_hint?: string | null }> = [];
  for (const f of FEEDS) {
    for (let p = 1; p <= (f.pages ?? 1); p++) {
      const page = await fetchPage(p === 1 ? f.url : `${f.url}${f.url.includes("?") ? "&" : "?"}paged=${p}`, { timeoutMs: 12_000 });
      if (!page || page.status >= 400) {
        if (p === 1) errors.push(`${f.source}: feed ${page?.status ?? "unreachable"}`);
        break;
      }
      const items = feedItems(page.html);
      if (!items.length) break;
      for (const it of items) if (!SKIP_TITLE.test(it.title)) found.push({ url: it.url.split("#")[0]!, source: f.source, title: it.title.slice(0, 300), published_at: it.published });
    }
  }
  // Twice a day (the 00:07 and 12:07 UTC runs), one Groq web search for sites without feeds.
  const hour = new Date().getUTCHours();
  if (hour % 12 < 6) {
    const q = SEARCHES[Math.floor(Date.now() / (12 * 3_600_000)) % SEARCHES.length]!;
    const hits = await groqSearchJSON<{ results?: Array<{ title?: string; url?: string; officialUrl?: string }> }>(
      `Search the web: ${q}. Return {"results":[{"title":"...","url":"page announcing it","officialUrl":"the provider's own application or information page, or null"}]} with up to 15 separate opportunities (not lists or category pages). Only ones with a deadline after ${today()} that Nigerians can apply for.`,
    );
    for (const h of hits?.results ?? []) {
      if (!h.url || !/^https?:\/\//.test(h.url) || !h.title || SKIP_TITLE.test(h.title)) continue;
      const hint = h.officialUrl && /^https?:\/\//.test(h.officialUrl) && !isAggregator(h.officialUrl) ? h.officialUrl : null;
      found.push({ url: h.url.split("#")[0]!, source: `search:${hostOf(h.url)}`, title: h.title.slice(0, 300), published_at: new Date().toISOString(), official_hint: hint });
    }
  }
  const unique = [...new Map(found.map((x) => [x.url, x])).values()];
  let queued = 0;
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await db.from("collected_posts").upsert(unique.slice(i, i + 200), { onConflict: "url", ignoreDuplicates: true }).select("url");
    if (error) errors.push(`db: ${error.message}`);
    queued += data?.length ?? 0;
  }
  return { queued, seen: unique.length, errors };
}

/* ---------------- process ---------------- */

type Lead = { kind?: string; title?: string; provider?: string; officialUrl?: string | null; deadline?: string | null; openToNigerians?: boolean | null; chargesFee?: boolean };
type Rec = Record<string, unknown> & {
  confirms?: boolean; isOpen?: boolean; chargesFee?: boolean; whoCanApply?: string; title?: string; shortTitle?: string; deadline?: string | null; eligibleCountries?: unknown; levels?: unknown; hostCountry?: string;
};

const LEAD_SYS = `You read a post from an opportunity website and extract the opportunity it announces. Reply with JSON only:
{"kind":"scholarship|fellowship|grant|internship|graduate-programme|competition|training|conference|exchange|not-an-opportunity|list-of-many",
 "title":"the programme's own name with year or cycle","provider":"organisation that runs it",
 "officialUrl":"the provider's own application or information page, chosen ONLY from the links given, or null",
 "deadline":"YYYY-MM-DD or null","openToNigerians":true|false|null,"chargesFee":true|false}
Use "list-of-many" for roundups of several opportunities. Never guess a URL that isn't in the list.`;

const REC_SYS = `You check an opportunity against its OFFICIAL page and write a listing for Nigerian students, in your own words (never copy sentences).
Use only facts stated on the official page text given. If the page doesn't state something, use null or "verify".
Reply with JSON only, with these keys:
{"confirms":true if this page is the official page for this opportunity,
 "isOpen":true only if the page shows applications are currently open or opening for the stated cycle,
 "chargesFee":true if applicants must pay anything to apply,
 "whoCanApply":"nigeria" if the page names Nigeria or Nigerians; "africa" if it says African countries/nationals; "worldwide" only if it explicitly says all countries, any nationality or international applicants; "restricted" if limited to certain other countries, residents, or members/staff/students of particular institutions; "unclear" otherwise,
 "title":"name with year/cycle","shortTitle":"≤ 40 chars","summary":"≤ 180 chars, plain, what it is and who for",
 "provider":"...","hostCountry":"ISO-3166 alpha-2 of where it's hosted, or XX if online/many",
 "levels":["secondary"|"undergraduate"|"postgraduate"],"fields":["engineering"|"medicine"|"law"|"business"|"science"|"computing"|"arts"|"any"],
 "funding":"full|partial|stipend|travel","amountText":"what winners get, ≤ 120 chars",
 "opens":"YYYY-MM-DD or null","deadline":"YYYY-MM-DD as stated on the page, or null","deadlineNote":"time zone or detail, or null",
 "eligibleCountries":"any" or ["NG", ...],"eligibilityNote":"≤ 120 chars or null",
 "minCgpa":{"value":number,"scale":4|5|7|10} or null,
 "requirements":[{"doc":"waec|jamb|cgpa-slip|transcript|student-id|passport|english-test|cv|recommendation|statement|proof-of-funds|admission-letter|research-proposal|state-of-origin","label":"≤ 60 chars","status":"confirmed|verify"}],
 "statementPrompt":{"prompt":"...","words":number} or null,
 "article":{"dek":"2 sentences","whoFor":["3 short bullets"],"whatYouGet":"1-2 sentences","howToApply":["3-5 steps"],"tips":"1-2 sentences","commonMistake":"1 sentence"}}`;

/** Drops tracking parameters (utm_*, fbclid, gclid…) so links are clean and dedupe works. */
function cleanUrl(url: string) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|source$)/i.test(k)) u.searchParams.delete(k);
    u.hash = "";
    return u.toString();
  } catch {
    return url;
  }
}

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

async function existingKeys() {
  const db = adminDb();
  const { data } = await db.from("collected_opportunities").select("slug, official_key, title_key");
  const official = new Set<string>(OPPORTUNITIES.map((o) => officialKey(o.officialUrl)));
  const titles = new Set<string>(OPPORTUNITIES.map((o) => titleKey(o.title)));
  const slugs = new Set<string>(OPPORTUNITIES.map((o) => o.slug));
  for (const r of data ?? []) {
    official.add(r.official_key);
    titles.add(r.title_key);
    slugs.add(r.slug);
  }
  return { official, titles, slugs };
}

export async function processQueue(budgetMs = 240_000, max = 12): Promise<{ done: Record<string, number>; stoppedBy?: string }> {
  const started = Date.now();
  const db = adminDb();
  const done: Record<string, number> = {};
  const count = (k: string) => (done[k] = (done[k] ?? 0) + 1);
  const { data: recent } = await db.from("collected_posts").select("url, source, title, tries, official_hint").eq("status", "queued").lt("tries", 3).order("published_at", { ascending: false, nullsFirst: false }).limit(80);
  if (!recent?.length) return { done };
  // Likely fits first, then the newest; job ads that slipped into the queue are dropped without using AI.
  const skip = recent.filter((p) => SKIP_TITLE.test(p.title));
  if (skip.length) await db.from("collected_posts").update({ status: "rejected", reason: "not a student opportunity (title)", processed_at: new Date().toISOString() }).in("url", skip.map((p) => p.url));
  const rest = recent.filter((p) => !SKIP_TITLE.test(p.title));
  const queue = [...rest.filter((p) => PRIORITY_TITLE.test(p.title)), ...rest.filter((p) => !PRIORITY_TITLE.test(p.title))].slice(0, max);
  if (!queue.length) return { done };
  const keys = await existingKeys();

  for (const post of queue) {
    if (Date.now() - started > budgetMs) return { done, stoppedBy: "time" };
    const mark = (status: string, reason?: string, slug?: string) =>
      db.from("collected_posts").update({ status, reason: reason?.slice(0, 300) ?? null, slug: slug ?? null, processed_at: new Date().toISOString(), tries: post.tries + 1 }).eq("url", post.url);
    try {
      const outcome = await handle(post, keys);
      count(outcome.status === "added" ? "added" : outcome.reason ?? outcome.status);
      await mark(outcome.status, outcome.reason, outcome.slug);
    } catch (e) {
      if (e instanceof RateLimited) return { done, stoppedBy: "rate-limit" };
      count("error");
      await mark(post.tries + 1 >= 3 ? "error" : "queued", e instanceof Error ? e.message : "error");
    }
  }
  return { done };
}

async function handle(post: { url: string; source: string; title: string; official_hint?: string | null }, keys: Awaited<ReturnType<typeof existingKeys>>): Promise<{ status: "added" | "rejected" | "duplicate"; reason?: string; slug?: string }> {
  const db = adminDb();
  if (keys.titles.has(titleKey(post.title))) return { status: "duplicate", reason: "same title" };

  // 1. Read the post and pick out the lead.
  let lead: Lead | null = null;
  const page = hostOf(post.url) === "linkedin.com" ? null : await fetchPage(post.url);
  if (page?.html) {
    const links = outboundLinks(page.html, page.url).filter((l) => !isAggregator(l.url));
    lead = await groqJSON<Lead>(LEAD_SYS, `Post title: ${post.title}\nToday: ${today()}\n\nPost text:\n${htmlToText(page.html, 4500)}\n\nLinks in the post:\n${links.map((l, i) => `${i + 1}. ${l.url} (${l.text})`).join("\n") || "none"}`, { maxTokens: 700 });
  } else {
    lead = { kind: "scholarship", title: post.title, officialUrl: null };
  }
  if (!lead) return { status: "rejected", reason: "could not read post" };
  if (!lead.kind || lead.kind === "not-an-opportunity" || lead.kind === "list-of-many") return { status: "rejected", reason: `not a single opportunity (${lead.kind ?? "?"})` };
  if (lead.openToNigerians === false) return { status: "rejected", reason: "not open to Nigerians" };
  if (lead.chargesFee) return { status: "rejected", reason: "charges a fee" };
  if (lead.deadline && /^\d{4}-\d{2}-\d{2}$/.test(lead.deadline) && lead.deadline < plusDays(2)) return { status: "rejected", reason: "closed or closing" };
  if (lead.title && keys.titles.has(titleKey(lead.title))) return { status: "duplicate", reason: "same programme" };

  // 2. The official page must be linked from the post (Groq web search costs most of a day's free tokens).
  // From the post's own links; otherwise the official page the web search found (still checked below).
  const officialUrl = lead.officialUrl && !isAggregator(lead.officialUrl) ? lead.officialUrl : (post.official_hint ?? null);
  if (!officialUrl || !/^https?:\/\//.test(officialUrl)) return { status: "rejected", reason: "no official page found" };
  if (keys.official.has(officialKey(officialUrl))) return { status: "duplicate", reason: "same official page" };

  // 3. Confirm everything on the official page.
  const off = await fetchPage(officialUrl);
  const offText = off?.html ? htmlToText(off.html, 7000) : "";
  if (!off || off.status >= 400 || offText.length < 300) return { status: "rejected", reason: `official page unreadable (${off?.status ?? "no response"})` };
  const finalUrl = cleanUrl(off.url.startsWith("https://") ? off.url : officialUrl.replace(/^http:/, "https:"));
  if (keys.official.has(officialKey(finalUrl))) return { status: "duplicate", reason: "same official page" };

  const r = await groqJSON<Rec>(REC_SYS, `Opportunity: ${lead.title ?? post.title}${lead.provider ? ` (${lead.provider})` : ""}\nToday: ${today()}\nOfficial page: ${finalUrl}\n\nOfficial page text:\n${offText}`, { maxTokens: 1800 });
  if (!r) return { status: "rejected", reason: "could not read official page" };
  if (!r.confirms) return { status: "rejected", reason: "official page doesn't match" };
  if (r.chargesFee) return { status: "rejected", reason: "charges a fee" };
  if (!r.isOpen) return { status: "rejected", reason: "not open on official page" };
  if (!r.deadline || !/^\d{4}-\d{2}-\d{2}$/.test(r.deadline)) return { status: "rejected", reason: "no deadline on official page" };
  if (r.deadline < plusDays(2)) return { status: "rejected", reason: "closed or closing" };
  const who = String(r.whoCanApply ?? "unclear");
  if (!["nigeria", "africa", "worldwide"].includes(who)) return { status: "rejected", reason: who === "restricted" ? "restricted eligibility" : "eligibility unclear" };
  const elig = r.eligibleCountries;
  if (!(elig === "any" || (Array.isArray(elig) && elig.map(String).map((c) => c.toUpperCase()).includes("NG")))) return { status: "rejected", reason: "not open to Nigerians" };
  if (!Array.isArray(r.levels) || !r.levels.length) return { status: "rejected", reason: "no level" };

  // 4. Save it in the same shape as content/opportunities/*.json.
  const title = String(r.title ?? lead.title ?? post.title).slice(0, 140);
  const tk = titleKey(title);
  if (keys.titles.has(tk)) return { status: "duplicate", reason: "same programme" };
  let slug = slugify(title) || slugify(post.title);
  if (!/\d{4}/.test(slug)) slug = `${slug}-${r.deadline.slice(0, 4)}`;
  if (keys.slugs.has(slug)) slug = `${slug}-${hostOf(finalUrl).split(".")[0]}`;
  const d = today();
  const record = {
    status: "live",
    slug,
    title,
    shortTitle: String(r.shortTitle ?? title).slice(0, 60),
    summary: String(r.summary ?? "").slice(0, 200),
    provider: String(r.provider ?? lead.provider ?? ""),
    hostCountry: String(r.hostCountry ?? "XX").toUpperCase().slice(0, 2),
    levels: r.levels,
    fields: Array.isArray(r.fields) && r.fields.length ? r.fields : ["any"],
    funding: r.funding ?? "partial",
    amountText: r.amountText ?? "",
    opens: r.opens ?? null,
    deadline: r.deadline,
    deadlineNote: r.deadlineNote ?? null,
    eligibleCountries: elig === "any" ? "any" : (elig as string[]).map((c) => String(c).toUpperCase()),
    eligibilityNote: r.eligibilityNote ?? null,
    minCgpa: r.minCgpa ?? null,
    requirements: Array.isArray(r.requirements) ? r.requirements : [],
    statementPrompt: r.statementPrompt ?? null,
    officialUrl: finalUrl,
    sources: [finalUrl, post.url],
    article: r.article ?? null,
    notes: `Collected automatically from ${post.source}; programme facts need independent official-source confirmation.`,
    verification: {
      officialSource: {
        status: "unconfirmed",
        checkedAt: d,
        source: finalUrl,
        method: "collector",
        evidence: "Collector captured an official-looking page; ownership and this application cycle need independent confirmation.",
      },
    },
    collected: true,
    addedAt: d,
    updatedAt: d,
    lastVerified: d,
  };
  const { error } = await db.from("collected_opportunities").insert({ slug, status: "live", record, official_key: officialKey(finalUrl), title_key: tk, deadline: r.deadline });
  if (error) return { status: "duplicate", reason: `db: ${error.message}` };
  keys.official.add(officialKey(finalUrl));
  keys.titles.add(tk);
  keys.slugs.add(slug);
  await db.from("collector_state").update({ changed_at: new Date().toISOString() }).eq("id", 1);
  return { status: "added", slug };
}

/* ---------------- expire + publish ---------------- */

export async function expire(): Promise<number> {
  const db = adminDb();
  const { data } = await db.from("collected_opportunities").update({ status: "expired", updated_at: new Date().toISOString() }).eq("status", "live").lt("deadline", today()).select("slug");
  if (data?.length) await db.from("collector_state").update({ changed_at: new Date().toISOString() }).eq("id", 1);
  return data?.length ?? 0;
}

/** Rebuilds the site (Vercel deploy hook) when listings changed since the last rebuild. Static listings also expire daily. */
export async function publish(force = false): Promise<string> {
  const hook = process.env.DEPLOY_HOOK_URL;
  if (!hook) return "no DEPLOY_HOOK_URL set";
  const db = adminDb();
  const { data: s } = await db.from("collector_state").select("changed_at, deployed_at").eq("id", 1).single();
  const changed = s?.changed_at && (!s.deployed_at || s.changed_at > s.deployed_at);
  const stale = !s?.deployed_at || Date.now() - Date.parse(s.deployed_at) > 20 * 3_600_000;
  if (!force && !changed && !stale) return "nothing new";
  const res = await fetch(hook, { method: "POST" });
  if (!res.ok) return `deploy hook failed (${res.status})`;
  await db.from("collector_state").update({ deployed_at: new Date().toISOString() }).eq("id", 1);
  return "rebuild started";
}
