import type { CheckStatus, Opportunity, VerifiedField } from "@/data/types";
import type { CycleProvenance, FactProvenance } from "@/domain/sources/provenance";
import type { HealthState } from "@/domain/sources/types";
import { recencyOf } from "@/lib/recency";
import { CHECK_LABEL } from "@/lib/trust-glossary";

/**
 * Public provenance read model (M12 UI and trust layer). Pure: plain rows in, plain public words out.
 *
 * What it answers for each important fact of a listing: what Providia states, where that comes from, when the source was
 * last checked, whether it changed, how far it is confirmed and whether the source is reachable.
 *
 * Rules (tested in tests/unit/provenance-*.spec.ts):
 *  - The public word "Verified" is never produced (src/lib/trust-glossary.ts). Check dates use the glossary wording.
 *  - A fact with no value or no source says "Not confirmed". Unknown stays unknown, nothing is defaulted.
 *  - Internal data never reaches the output: no flag reasons, reviewer notes, contacts, editorial states, snapshot, source
 *    or evidence ids, correction records. The input types that carry them are reduced to the few public fields below.
 *  - Source links are only ever http(s) URLs.
 *  - Change history comes from recorded change events and nothing else.
 */

export const PUBLIC_FACT_KEYS = ["deadline", "status", "funding", "eligibility", "provider", "application_url"] as const;
export type PublicFactKey = (typeof PUBLIC_FACT_KEYS)[number];

export const FACT_LABEL: Record<PublicFactKey, string> = {
  deadline: "Deadline",
  status: "Opening status",
  funding: "Funding",
  eligibility: "Eligibility",
  provider: "Provider",
  application_url: "Application link",
};

export type PublicCheckState = "confirmed" | "changed" | "not_confirmed" | "under_review" | "sources_disagree" | "read_automatically" | "reviewed";
export type PublicHealth = "healthy" | "restored" | "unreachable" | "retrying" | "redirected" | "moved" | "not_checked_any_more" | "not_recorded";

/** Plain-language check wording. "Verified" is deliberately absent. */
export const CHECK_WORDING: Record<PublicCheckState, { label: string; meaning: string }> = {
  confirmed: { label: "Matched the official page", meaning: "At the last check this matched what the official page said." },
  changed: { label: "Changed on the official page", meaning: "The official page changed and we re-checked it. The value shown is the current one we know of." },
  not_confirmed: { label: "Not confirmed", meaning: "We have not been able to confirm this against an official page. Check the official page before relying on it." },
  under_review: { label: "Being re-checked", meaning: "A recent change or report on this detail is being looked at by an editor. Check the official page." },
  sources_disagree: { label: "Sources disagree", meaning: "Sources we know of say different things about this detail. Check the official page." },
  read_automatically: { label: "Read from the page, not yet reviewed", meaning: "Our system read this from the source page. A person has not reviewed it." },
  reviewed: { label: "Reviewed by an editor", meaning: "An editor looked at this against a source. It is not a guarantee. Check the official page." },
};

export const HEALTH_WORDING: Record<PublicHealth, { label: string; meaning: string }> = {
  healthy: { label: "Reachable at the last check", meaning: "The source page loaded when we last looked." },
  restored: { label: "Restored", meaning: "The source page could not be reached for a while and loaded again at the latest check." },
  unreachable: { label: "Could not be reached recently", meaning: "We could not load the source page at our recent checks. What we show is the last good copy and is not refreshed." },
  retrying: { label: "Could not be reached at the latest check", meaning: "The latest check failed. We are trying again." },
  redirected: { label: "Page now redirects", meaning: "The source address now sends visitors elsewhere. We are reviewing it." },
  moved: { label: "Page has moved", meaning: "The source page moved permanently. We are looking for its new address." },
  not_checked_any_more: { label: "No longer being checked", meaning: "This listing is no longer live, so its source is not being checked." },
  not_recorded: { label: "Not recorded", meaning: "We do not have a record of how reachable this source is." },
};

const HEALTH_RANK: Record<PublicHealth, number> = { healthy: 0, restored: 1, not_checked_any_more: 2, not_recorded: 3, redirected: 4, moved: 4, retrying: 5, unreachable: 6 };

export function publicHealth(state: HealthState | "unknown" | null | undefined): PublicHealth {
  switch (state) {
    case "healthy": return "healthy";
    case "restored": return "restored";
    case "degraded": return "retrying";
    case "unavailable": return "unreachable";
    case "redirected": return "redirected";
    case "replaced": return "moved";
    case "expired": return "not_checked_any_more";
    default: return "not_recorded";
  }
}

export interface PublicSource {
  url: string;
  /** Plain description of the kind of source and how much it counts. */
  kind: string;
  /** 1 (organiser's own page) to 4 (community lead). Null when the source type is not recorded. */
  tier: 1 | 2 | 3 | 4 | null;
  official: boolean;
}

export interface PublicFact {
  key: PublicFactKey;
  label: string;
  /** What Providia states, or "Not confirmed". Never empty. */
  value: string;
  known: boolean;
  source: PublicSource | null;
  /** ISO date of the last check of the source behind this fact, or null. */
  lastChecked: string | null;
  /** Glossary wording, for example "Checked 3 days ago" or "Check date not recorded". */
  checkedLabel: string;
  check: { state: PublicCheckState; label: string; meaning: string };
  changed: { changed: boolean; on: string | null };
  health: { state: PublicHealth; label: string; meaning: string };
}

export type HistoryKind = "deadline_changed" | "opening_changed" | "reopened" | "closed" | "funding_changed" | "eligibility_changed" | "requirements_changed" | "application_link_changed" | "official_page_changed" | "source_restored" | "source_unreachable";

export interface HistoryEntry {
  /** Stable key for lists, built from the date, kind and detail only. */
  id: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  kind: HistoryKind;
  title: string;
  detail: string | null;
}

export interface PublicProvenance {
  facts: PublicFact[];
  history: HistoryEntry[];
  summary: { health: { state: PublicHealth; label: string; meaning: string }; lastChecked: string | null; checkedLabel: string; sourceCount: number };
  /** True when per-fact source data from the source network (not just the listing record) was available. */
  fromSourceNetwork: boolean;
}

// ----------------------------------------------------------------------------------------------------------------------
// Small helpers

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
export function isoDay(value: unknown): string | null {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return null;
  const day = value.slice(0, 10);
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === day ? day : null;
}
export function formatDay(iso: string | null | undefined): string {
  const d = isoDay(iso ?? null);
  if (!d) return "";
  return `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
}
export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
const NOT_CONFIRMED = "Not confirmed";

const TIER_KIND: Record<number, { kind: string; official: boolean }> = {
  1: { kind: "Official page (the organiser's own)", official: true },
  2: { kind: "Official announcement", official: true },
  3: { kind: "Reputable secondary source (not official)", official: false },
  4: { kind: "Community lead (not official)", official: false },
};
const tierOf = (n: number): 1 | 2 | 3 | 4 | null => (n === 1 || n === 2 || n === 3 || n === 4 ? n : null);

// ----------------------------------------------------------------------------------------------------------------------
// The facts, as the listing record (src/data) states them

const LEVEL_WORD: Record<string, string> = { secondary: "secondary school", undergraduate: "undergraduate", postgraduate: "postgraduate" };
const FUNDING_WORD: Record<string, string> = { full: "Full funding", partial: "Partial funding", stipend: "Stipend", travel: "Travel support" };

export function statusText(o: Pick<Opportunity, "opens" | "deadline">, today: string): { text: string; open: boolean } {
  const deadline = isoDay(o.deadline);
  const opens = isoDay(o.opens);
  if (deadline && deadline < today) return { text: `Closed on ${formatDay(deadline)}`, open: false };
  if (opens && opens > today) return { text: `Not open yet. Opens ${formatDay(opens)}`, open: false };
  if (deadline) return { text: "Open", open: true };
  return { text: NOT_CONFIRMED, open: false };
}

function eligibilityText(o: Opportunity, countryName: (c: string) => string): string | null {
  const parts: string[] = [];
  const c = o.eligibility?.countries;
  if (Array.isArray(c) && c.length) parts.push(`Open to applicants from ${c.map(countryName).join(", ")}`);
  else if (c === "any") parts.push("Open to applicants from any country");
  if (o.levels?.length) parts.push(`Levels: ${o.levels.map((l) => LEVEL_WORD[l] ?? l).join(", ")}`);
  if (o.minCgpa) parts.push(`Minimum CGPA ${o.minCgpa.value} on a ${o.minCgpa.scale}-point scale`);
  if (o.eligibility?.note?.trim()) parts.push(o.eligibility.note.trim());
  return parts.length ? parts.join(". ") + "." : null;
}

function fundingText(o: Opportunity): string | null {
  const word = FUNDING_WORD[o.funding];
  const amount = o.amountText?.trim();
  if (amount && word) return `${word}: ${amount}`;
  return amount || word || null;
}

const VERIFICATION_FIELD: Record<PublicFactKey, VerifiedField | null> = {
  deadline: "deadline",
  status: null,
  funding: "funding",
  eligibility: "eligibility",
  provider: "provider",
  application_url: "applicationPortal",
};

function kindOfStaticSource(url: string, o: Opportunity): PublicSource {
  const official = url === o.officialUrl;
  return official ? { url, kind: TIER_KIND[1].kind, tier: 1, official: true } : { url, kind: "Page the details were checked against", tier: null, official: false };
}

function checkStateFromStatus(status: CheckStatus | undefined): PublicCheckState {
  if (status === "confirmed") return "confirmed";
  if (status === "changed") return "changed";
  return "not_confirmed";
}

export interface StaticInput {
  opportunity: Opportunity;
  today: string;
  countryName?: (code: string) => string;
}

/** Facts derived only from the listing record. This is also the whole answer when the source network has no row for the listing. */
export function staticFacts({ opportunity: o, today, countryName = (c) => c }: StaticInput): PublicFact[] {
  const v = o.verification;
  const official = safeHttpUrl(o.officialUrl);
  const status = statusText(o, today);
  const raw: Record<PublicFactKey, { value: string | null; url: string | null }> = {
    deadline: { value: isoDay(o.deadline) ? `${formatDay(o.deadline)}${o.deadlineNote ? `, ${o.deadlineNote}` : ""}` : null, url: official },
    status: { value: status.text === NOT_CONFIRMED ? null : status.text, url: official },
    funding: { value: fundingText(o), url: official },
    eligibility: { value: eligibilityText(o, countryName), url: official },
    provider: { value: o.provider?.trim() || null, url: official },
    application_url: { value: official ? "Official application page" : null, url: official },
  };
  return PUBLIC_FACT_KEYS.map((key) => {
    const field = VERIFICATION_FIELD[key];
    const check = field ? v?.[field] : undefined;
    const known = raw[key].value !== null;
    // Opening status is computed from the dates, so it is only as confirmed as the deadline it is computed from.
    const basis = key === "status" ? v?.deadline : check;
    const sourceUrl = safeHttpUrl(basis?.source) ?? raw[key].url;
    const lastChecked = isoDay(basis?.checkedAt);
    const state: PublicCheckState = known ? checkStateFromStatus(basis?.status) : "not_confirmed";
    return {
      key,
      label: FACT_LABEL[key],
      value: raw[key].value ?? NOT_CONFIRMED,
      known,
      source: sourceUrl && known ? kindOfStaticSource(sourceUrl, o) : null,
      lastChecked,
      checkedLabel: recencyOf(lastChecked ?? undefined, today).label,
      check: { state, ...CHECK_WORDING[state] },
      changed: { changed: basis?.status === "changed", on: basis?.status === "changed" ? lastChecked : null },
      health: { state: "not_recorded" as const, ...HEALTH_WORDING.not_recorded },
    };
  });
}

// ----------------------------------------------------------------------------------------------------------------------
// Merge the source network's per-fact answer over the listing record

const DB_FACT: Record<PublicFactKey, string[]> = {
  deadline: ["deadline"],
  status: ["status"],
  funding: ["funding"],
  eligibility: ["eligibility"],
  provider: ["provider"],
  application_url: ["application_url"],
};

function checkStateFromNetwork(f: FactProvenance): PublicCheckState {
  switch (f.state) {
    case "verified": return "confirmed";
    case "reviewed_unverified": return "reviewed";
    case "observed_only": return "read_automatically";
    case "needs_review": return "under_review";
    case "conflicting": return "sources_disagree";
    default: return "not_confirmed";
  }
}

const NETWORK_SOURCE_RANK = (r: FactProvenance["sources"][number]) => [r.isOfficial ? 0 : 1, r.tier, r.role === "evidence" ? 0 : 1] as const;

function pickSource(f: FactProvenance): PublicSource | null {
  const ranked = [...f.sources].filter((s) => safeHttpUrl(s.url)).sort((a, b) => {
    const ra = NETWORK_SOURCE_RANK(a);
    const rb = NETWORK_SOURCE_RANK(b);
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
  });
  const s = ranked[0];
  if (!s) return null;
  const tier = tierOf(s.tier);
  const base = tier ? TIER_KIND[tier] : null;
  return { url: safeHttpUrl(s.url)!, kind: base?.kind ?? "Source", tier, official: s.isOfficial };
}

/** Overlay: the network wins where it has a real row; the listing record fills the rest. Never invents a source. */
export function mergeNetwork(base: PublicFact[], network: CycleProvenance | null, today: string): PublicFact[] {
  if (!network) return base;
  return base.map((fact) => {
    const nf = DB_FACT[fact.key].map((k) => network.facts.find((x) => x.factKey === k)).find((x): x is FactProvenance => !!x && (x.sources.length > 0 || x.openFlags.length > 0 || x.state !== "unknown"));
    if (!nf) return fact;
    const state = checkStateFromNetwork(nf);
    const lastChecked = isoDay(nf.lastChecked) ?? fact.lastChecked;
    const source = pickSource(nf) ?? fact.source;
    // The explainer folds "restored" into "healthy"; the per-source states keep it, so the public panel can say it.
    const health = nf.sources.length ? nf.sources.map((r) => publicHealth(r.health)).reduce<PublicHealth>((w, h) => (HEALTH_RANK[h] > HEALTH_RANK[w] ? h : w), "healthy") : "not_recorded";
    // A change that the network recorded is always shown; one the listing record already reported is kept.
    const changedOn = isoDay(nf.changed.lastChangeAt) ?? fact.changed.on;
    const changed = nf.changed.changed || fact.changed.changed;
    // "Matched the official page" needs the listing's own check to agree. Network states that mean more than the
    // listing record are used; "unknown" in the network never downgrades a confirmed listing check.
    let finalState: PublicCheckState = state === "not_confirmed" && fact.check.state !== "not_confirmed" ? fact.check.state : state;
    // A source that states a different value than the one shown must never read as "matched" or "reviewed".
    if (nf.sources.some((s) => s.agreesWithCanonical === false) && finalState !== "under_review") finalState = "sources_disagree";
    return {
      ...fact,
      source,
      lastChecked,
      checkedLabel: recencyOf(lastChecked ?? undefined, today).label,
      check: { state: finalState, ...CHECK_WORDING[finalState] },
      changed: { changed, on: changedOn },
      health: { state: health, ...HEALTH_WORDING[health] },
    };
  });
}

// ----------------------------------------------------------------------------------------------------------------------
// Change history

/** The few columns of public.source_change_log the public history reads. Everything else stays server side. */
export interface ChangeLogRow {
  entry_type: string;
  fact_key: string | null;
  detail_type: string | null;
  materiality: string | null;
  old_value: unknown;
  new_value: unknown;
  occurred_at: string | null;
}

const asDate = (v: unknown) => isoDay(v);

function historyFromRow(r: ChangeLogRow): HistoryEntry | null {
  const date = isoDay(r.occurred_at);
  if (!date) return null;
  const mk = (kind: HistoryKind, title: string, detail: string | null = null): HistoryEntry => ({ id: `${date}:${kind}:${detail ?? ""}`, date, kind, title, detail });
  if (r.entry_type === "source_event") {
    if (r.detail_type === "source_restored") return mk("source_restored", "Source restored", "The official page could be reached again and was checked.");
    if (r.detail_type === "source_unavailable") return mk("source_unreachable", "Source could not be reached", "We could not load the source page at several checks in a row.");
    return null;
  }
  if (r.entry_type !== "fact_change") return null;
  if (r.materiality !== "material" && r.materiality !== "critical") return null;
  const from = asDate(r.old_value);
  const to = asDate(r.new_value);
  const range = from && to ? `From ${formatDay(from)} to ${formatDay(to)}.` : to ? `Now ${formatDay(to)}.` : null;
  switch (r.detail_type) {
    case "deadline": return mk("deadline_changed", "Deadline changed", range ?? "The deadline on the official page differs from what we had listed.");
    case "closed": return mk("closed", "Closed", "The official page now says applications are closed.");
    case "opened": return mk("reopened", "Reopened", "The official page now says applications are open.");
    case "funding": return mk("funding_changed", "Funding details changed", "Check the official page for the current funding.");
    case "eligibility": return mk("eligibility_changed", "Eligibility details changed", "Check the official page for the current rules.");
    case "requirements": return mk("requirements_changed", "Application requirements changed", "Check the official page for the current requirements.");
    case "application_url": return mk("application_link_changed", "Application link changed", "The application link on the official page is different from the one we had.");
    case "official_url": return mk("official_page_changed", "Official page address changed", null);
    case "restored": return mk("source_restored", "Source restored", "The official page could be reached again and was checked.");
    case "source_unavailable": return mk("source_unreachable", "Source could not be reached", "We could not load the source page at several checks in a row.");
    default:
      if (r.fact_key === "opens_on") return mk("opening_changed", "Opening date changed", range ?? "The opening date on the official page differs from what we had listed.");
      return null; // "other" and unrecognised types are not described: nothing is invented
  }
}

const FIELD_HISTORY: Partial<Record<VerifiedField, { kind: HistoryKind; title: string }>> = {
  deadline: { kind: "deadline_changed", title: "Deadline changed" },
  funding: { kind: "funding_changed", title: "Funding details changed" },
  eligibility: { kind: "eligibility_changed", title: "Eligibility details changed" },
  applicationPortal: { kind: "application_link_changed", title: "Application link changed" },
  officialSource: { kind: "official_page_changed", title: "Official page address changed" },
};

/** Recorded changes from the listing's per-field check trail: only fields whose check status is "changed" and dated. */
export function historyFromListing(o: Pick<Opportunity, "verification">): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const [field, check] of Object.entries(o.verification ?? {}) as Array<[VerifiedField, NonNullable<Opportunity["verification"]>[VerifiedField]]>) {
    const date = isoDay(check?.checkedAt);
    const meta = FIELD_HISTORY[field];
    if (!check || check.status !== "changed" || !date || !meta) continue;
    out.push({ id: `${date}:${meta.kind}:`, date, kind: meta.kind, title: meta.title, detail: "Found different on the official page at a re-check. Check the official page for the current details." });
  }
  return out;
}

export function buildHistory(rows: ChangeLogRow[], listing: Pick<Opportunity, "verification">, limit = 50): HistoryEntry[] {
  const all = [...rows.map(historyFromRow).filter((x): x is HistoryEntry => !!x), ...historyFromListing(listing)];
  const seen = new Set<string>();
  const out: HistoryEntry[] = [];
  // A change both the network and the listing recorded on the same day appears once (the network row has more detail, so it goes first).
  for (const h of all.sort((a, b) => b.date.localeCompare(a.date) || (a.detail && !b.detail ? -1 : 0))) {
    const k = `${h.date}:${h.kind}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  return out.slice(0, limit);
}

// ----------------------------------------------------------------------------------------------------------------------
// Entry point

export function buildPublicProvenance(input: StaticInput & { network?: CycleProvenance | null; changeRows?: ChangeLogRow[] }): PublicProvenance {
  const facts = mergeNetwork(staticFacts(input), input.network ?? null, input.today);
  const state: PublicHealth = facts.some((f) => f.health.state !== "not_recorded") ? worstOfRecorded(facts) : "not_recorded";
  const lastChecked = facts.map((f) => f.lastChecked).filter((x): x is string => !!x).sort().pop() ?? null;
  return {
    facts,
    history: buildHistory(input.changeRows ?? [], input.opportunity),
    summary: {
      health: { state, ...HEALTH_WORDING[state] },
      lastChecked,
      checkedLabel: recencyOf(lastChecked ?? undefined, input.today).label,
      sourceCount: new Set(facts.map((f) => f.source?.url).filter(Boolean)).size,
    },
    fromSourceNetwork: !!input.network,
  };
}

function worstOfRecorded(facts: PublicFact[]): PublicHealth {
  return facts.filter((f) => f.health.state !== "not_recorded").reduce<PublicHealth>((w, f) => (HEALTH_RANK[f.health.state] > HEALTH_RANK[w] ? f.health.state : w), "healthy");
}

export { CHECK_LABEL };
