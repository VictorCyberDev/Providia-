import type { SupabaseClient } from "@supabase/supabase-js";
import { detectChanges } from "../../domain/sources/change";
import { contentHash, deadlineAppearsInText } from "../../domain/sources/deadline";
import { extractFacts, factSetFingerprint, FACT_EXTRACTOR_VERSION } from "../../domain/sources/facts";
import { classifyRedirect, nextHealth } from "../../domain/sources/health";
import { OBSERVED_FACT_KEYS, type CanonicalFacts, type DetectedChange, type FactSet, type HealthState, type ObservedFactKey, type RedirectScope, type SourceEventType } from "../../domain/sources/types";
import { hostUnderDomain, normalizeSourceUrl, sameSite } from "../../domain/sources/url";
import { htmlToText } from "../collector/web";
import { safeFetch, validatePublicUrl, type SafeFetchOptions, type SafeFetchResult } from "./safe-fetch";

/**
 * Safe rechecking of a source we already know (M27). Only the official URL stored on a live cycle is ever fetched:
 * never a URL taken from a fetched page. The pipeline is  context -> authority check -> safeFetch -> plan -> one
 * atomic database call. `planRecheck` is pure so every decision is unit-testable without a network or a database.
 */

export const RECHECK_EXTRACTOR_VERSION = `recheck-2/${FACT_EXTRACTOR_VERSION}`;

export type RecheckContext = {
  cycleStatus: string;
  providerDomains: string[];
  canonical: { deadline: string | null; opens_on: string | null; application_url: string | null; status: "open" | "closed" | null };
  strictVerified: boolean;
  verifiedFactKeys: string[];
  health: { state: HealthState; consecutiveFailures: number } | null;
  lastKnownGoodSnapshotId: number | null;
  previousFacts: Array<{ key: ObservedFactKey; value: string; fingerprint: string }>;
  previousAmbiguous: ObservedFactKey[];
};

export type RecheckTarget = { cycleId: string; slug: string; url: string; deadline: string };

export type RecheckRpcArgs = {
  p_cycle_id: string;
  p_url: string;
  p_normalized_url: string;
  p_content_hash: string;
  p_http_status: number | null;
  p_available: boolean;
  p_final_url: string | null;
  p_redirect_scope: RedirectScope;
  p_health_state: Exclude<HealthState, "expired">;
  p_facts: Array<{ key: ObservedFactKey; value: string; fingerprint: string; method: string; snippet: string }>;
  p_changes: Array<{ fact_key: ObservedFactKey; change_type: string; kind: string; old_value: string | null; new_value: string | null; materiality: string; affected_fact_keys: ObservedFactKey[]; reason: string }>;
  p_structured: Record<string, unknown>;
  p_extractor_version: string;
};

export type RecheckPlan =
  | { action: "skip"; reason: "cycle_ended" | "not_authoritative" | "unreadable_content" | "unsafe_url"; detail: string }
  | {
      action: "record";
      args: RecheckRpcArgs;
      summary: { available: boolean; deadlineFound: boolean; factsAccepted: boolean; closedSeen: boolean; healthState: HealthState; expectedEvents: SourceEventType[]; changes: DetectedChange[]; fetchFailure: string | null };
    };

/** Is this URL one we may recheck for this provider? When the provider has verified domains the host must sit under one. */
export function isAuthoritativeSource(url: string, providerDomains: readonly string[]): { ok: true } | { ok: false; reason: string } {
  const check = validatePublicUrl(url);
  if (!check.ok) return { ok: false, reason: check.detail };
  if (providerDomains.length && !providerDomains.some((d) => hostUnderDomain(check.url.hostname, d))) return { ok: false, reason: "host is not under any verified domain of the provider" };
  return { ok: true };
}

function toFactSet(ctx: RecheckContext): FactSet {
  const facts: FactSet["facts"] = {};
  for (const f of ctx.previousFacts) if ((OBSERVED_FACT_KEYS as readonly string[]).includes(f.key)) facts[f.key] = { key: f.key, value: f.value, fingerprint: f.fingerprint, evidence: { method: "phrase", snippet: "" } };
  return { facts, ambiguous: ctx.previousAmbiguous };
}

const tryNormalize = (u: string | null) => {
  if (!u) return null;
  try {
    return normalizeSourceUrl(u);
  } catch {
    return u;
  }
};

const SKIP_ON_FAILURE = new Set(["unsupported_content_type", "body_too_large"]);

export function planRecheck(target: RecheckTarget, ctx: RecheckContext, fetched: SafeFetchResult): RecheckPlan {
  if (ctx.cycleStatus !== "live") return { action: "skip", reason: "cycle_ended", detail: `cycle is ${ctx.cycleStatus}` };
  let normalized: string;
  try {
    normalized = normalizeSourceUrl(target.url);
  } catch {
    return { action: "skip", reason: "unsafe_url", detail: "unparseable source URL" };
  }
  // A page we are not willing or able to read is not evidence the source is down. Health is left alone.
  if (!fetched.ok && SKIP_ON_FAILURE.has(fetched.reason)) return { action: "skip", reason: "unreadable_content", detail: fetched.detail };

  let redirect: RedirectScope = "none";
  let finalUrl: string | null = null;
  let status: number | null = null;
  let text = "";
  let body = "";
  let fetchFailure: string | null = null;
  if (fetched.ok) {
    finalUrl = fetched.finalUrl;
    status = fetched.status;
    redirect = classifyRedirect(target.url, fetched.finalUrl, fetched.redirects, sameSite, tryNormalize(fetched.finalUrl) === normalized);
    // With verified domains, "same site" is not enough: the destination must still be under one of them.
    if (redirect !== "none" && redirect !== "cross_site" && ctx.providerDomains.length) {
      const host = new URL(fetched.finalUrl).hostname;
      if (!ctx.providerDomains.some((d) => hostUnderDomain(host, d))) redirect = "cross_site";
    }
    if (redirect !== "cross_site") {
      body = fetched.body;
      text = body ? htmlToText(body, 20_000) : "";
    }
  } else {
    fetchFailure = fetched.reason;
    status = fetched.status ?? null;
  }

  const readable = fetched.ok && redirect !== "cross_site" && fetched.status < 400 && text.length >= 300;
  const effectiveRedirect: RedirectScope = readable || redirect === "cross_site" ? redirect : "none";
  const t = nextHealth(ctx.health?.state ?? null, { available: readable, redirect: effectiveRedirect, failuresBefore: ctx.health?.consecutiveFailures ?? 0 });

  let facts: RecheckRpcArgs["p_facts"] = [];
  let changes: DetectedChange[] = [];
  let ambiguous: ObservedFactKey[] = [];
  let deadlineFound = false;
  let closedSeen = false;
  let factFingerprint: string | null = null;
  if (readable && t.factsAccepted) {
    const current = extractFacts({ text, html: body, baseUrl: finalUrl ?? target.url });
    ambiguous = current.ambiguous;
    facts = OBSERVED_FACT_KEYS.flatMap((k) => {
      const f = current.facts[k];
      return f ? [{ key: f.key, value: f.value, fingerprint: f.fingerprint, method: f.evidence.method, snippet: f.evidence.snippet }] : [];
    });
    deadlineFound = deadlineAppearsInText(text, target.deadline);
    closedSeen = current.facts.status?.value === "closed";
    factFingerprint = factSetFingerprint(current);
    const canonical: CanonicalFacts = {
      deadline: ctx.canonical.deadline,
      opens_on: ctx.canonical.opens_on,
      application_url: tryNormalize(ctx.canonical.application_url),
      status: ctx.canonical.status,
    };
    changes = detectChanges({
      previous: ctx.lastKnownGoodSnapshotId ? toFactSet(ctx) : null,
      current,
      canonical,
      verifiedFactKeys: ctx.strictVerified ? ctx.verifiedFactKeys : [],
    }).changes;
  }

  const hashInput = readable ? text : redirect === "cross_site" ? `redirected:${new URL(finalUrl!).hostname}` : `unavailable:${status ?? fetchFailure ?? "no-response"}`;
  return {
    action: "record",
    args: {
      p_cycle_id: target.cycleId,
      p_url: target.url,
      p_normalized_url: normalized,
      p_content_hash: contentHash(hashInput),
      p_http_status: status,
      p_available: readable,
      p_final_url: finalUrl,
      p_redirect_scope: effectiveRedirect,
      p_health_state: t.next as Exclude<HealthState, "expired">,
      p_facts: facts,
      p_changes: changes.map((c) => ({ fact_key: c.factKey, change_type: c.changeType, kind: c.kind, old_value: c.oldValue, new_value: c.newValue, materiality: c.materiality, affected_fact_keys: c.affectedFactKeys, reason: c.reason })),
      p_structured: { deadlineFound, textLength: text.length, finalUrl, ambiguous, redirects: fetched.ok ? fetched.redirects.length : 0, factSetFingerprint: factFingerprint, fetchFailure },
      p_extractor_version: RECHECK_EXTRACTOR_VERSION,
    },
    summary: { available: readable, deadlineFound, factsAccepted: readable && t.factsAccepted, closedSeen, healthState: t.next, expectedEvents: t.events, changes, fetchFailure },
  };
}

export type RecheckOutcome = {
  slug: string;
  skipped: string | null;
  available: boolean;
  deadlineFound: boolean;
  closedSeen: boolean;
  changed: boolean;
  materialChanges: number;
  healthState: HealthState | null;
  events: string[];
};

type Fetcher = (url: string, options?: SafeFetchOptions) => Promise<SafeFetchResult>;

/** One source, end to end. Throws only when the database call fails (the caller counts that as a failed recheck). */
export async function recheckSource(db: SupabaseClient, target: RecheckTarget, opts: { fetcher?: Fetcher; fetchOptions?: SafeFetchOptions } = {}): Promise<RecheckOutcome> {
  const fetcher = opts.fetcher ?? safeFetch;
  let normalized: string;
  try {
    normalized = normalizeSourceUrl(target.url);
  } catch {
    return { slug: target.slug, skipped: "unsafe_url", available: false, deadlineFound: false, closedSeen: false, changed: false, materialChanges: 0, healthState: null, events: [] };
  }
  const { data: ctxRaw, error: ctxErr } = await db.rpc("source_recheck_context", { p_cycle_id: target.cycleId, p_normalized_url: normalized });
  if (ctxErr || !ctxRaw) throw new Error(`recheck context failed: ${ctxErr?.message ?? "empty"}`);
  const ctx = ctxRaw as RecheckContext;
  const skipped = (reason: string): RecheckOutcome => ({ slug: target.slug, skipped: reason, available: false, deadlineFound: false, closedSeen: false, changed: false, materialChanges: 0, healthState: null, events: [] });
  if (ctx.cycleStatus !== "live") return skipped("cycle_ended");
  const authority = isAuthoritativeSource(target.url, ctx.providerDomains);
  if (!authority.ok) return skipped("not_authoritative");

  const fetched = await fetcher(target.url, { timeoutMs: 10_000, ...opts.fetchOptions });
  const plan = planRecheck(target, ctx, fetched);
  if (plan.action === "skip") return skipped(plan.reason);
  const { data: res, error } = await db.rpc("source_record_recheck", plan.args);
  if (error) throw new Error(`recheck record failed: ${error.message}`);
  const r = res as { contentChanged?: boolean; events?: string[] } | null;
  return {
    slug: target.slug,
    skipped: null,
    available: plan.summary.available,
    deadlineFound: plan.summary.deadlineFound,
    closedSeen: plan.summary.closedSeen,
    changed: !!r?.contentChanged,
    materialChanges: plan.summary.changes.filter((c) => c.materiality === "material" || c.materiality === "critical").length,
    healthState: plan.summary.healthState,
    events: r?.events ?? [],
  };
}
