import { z } from "zod";
import { isoDay } from "./public-provenance";

/**
 * Public "report a correction" intake (M12). A correction is a CLAIM, never a fact. This module validates it, rate limits it
 * and stores it through public.source_submit_correction (0043), which changes nothing about any listing. An editor reviews it
 * in /admin/sources; accepting only opens a review flag; applying records REVIEWED evidence through the M3 gate.
 * It is never applied automatically and the evidence URL is stored, never fetched.
 *
 * The store is an interface so every rule below is tested without a database.
 */

export const CORRECTION_FACTS = ["deadline", "opens_on", "status", "funding", "eligibility", "requirements", "application_url", "official_url", "provider"] as const;
export type CorrectionFact = (typeof CORRECTION_FACTS)[number];

export const CORRECTION_FACT_LABEL: Record<CorrectionFact, string> = {
  deadline: "Deadline",
  opens_on: "Opening date",
  status: "Open or closed",
  funding: "Funding",
  eligibility: "Eligibility",
  requirements: "Application requirements",
  application_url: "Application link",
  official_url: "Official page address",
  provider: "Provider or organiser name",
};

export const LIMITS = { claimedMax: 500, noteMax: 1000, urlMax: 500, perIpPerHour: 5, perProviderPerHour: 20, openDuplicatesScanned: 30 } as const;

const PROVIDER_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CYCLE_ID = /^cycle:[A-Za-z0-9][A-Za-z0-9:._-]{0,198}$/;

/** https only, no credentials, no IP literal, no single-label or internal host. The URL is never fetched by Providia. */
export function evidenceUrlProblem(raw: string): string | null {
  if (raw.length > LIMITS.urlMax) return "too long";
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "not a web address";
  }
  if (u.protocol !== "https:") return "must start with https://";
  if (u.username || u.password) return "must not contain a username or password";
  if (u.port) return "must not name a port";
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || /^\[/.test(host) || /^\d+(\.\d+){0,3}$/.test(host) || /\.(local|internal|corp|lan|test|localhost|home|invalid)$/.test(host) || host === "localhost") return "must be a public website address";
  return null;
}

const text = (max: number) => z.string().trim().max(max);

export const correctionSchema = z
  .object({
    provider: z.string().trim().min(1).max(100).regex(PROVIDER_SLUG, "not a provider"),
    cycle: z.string().trim().regex(CYCLE_ID, "not a listing").optional(),
    fact: z.enum(CORRECTION_FACTS),
    claimed: text(LIMITS.claimedMax).min(1, "say what the correct value is"),
    evidenceUrl: text(LIMITS.urlMax).optional(),
    note: text(LIMITS.noteMax).optional(),
    /** Honeypot: a person never fills this in. */
    website: z.string().max(200).optional(),
  })
  .strict();

export type CorrectionInput = z.infer<typeof correctionSchema>;
export type Problem = { field: string; message: string };

/** Value rules per fact. Dates must be real calendar dates; links must be https. Free text stays text. */
export function claimedValueProblem(fact: CorrectionFact, claimed: string): string | null {
  switch (fact) {
    case "deadline":
    case "opens_on":
      return isoDay(claimed) && claimed.length === 10 ? null : "use the date format YYYY-MM-DD";
    case "status":
      return claimed === "open" || claimed === "closed" ? null : "say open or closed";
    case "application_url":
    case "official_url":
      return evidenceUrlProblem(claimed);
    default:
      return null;
  }
}

export type Parsed = { ok: true; value: CorrectionInput & { evidenceUrl?: string; cycle?: string } } | { ok: false; problems: Problem[] };

/** Field paths and messages only: submitted values are never echoed back. */
export function parseCorrection(body: unknown): Parsed {
  const r = correctionSchema.safeParse(body);
  if (!r.success) return { ok: false, problems: r.error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message })) };
  const v = r.data;
  const problems: Problem[] = [];
  const cp = claimedValueProblem(v.fact, v.claimed);
  if (cp) problems.push({ field: "claimed", message: cp });
  if (v.evidenceUrl) {
    const ep = evidenceUrlProblem(v.evidenceUrl);
    if (ep) problems.push({ field: "evidenceUrl", message: ep });
  }
  return problems.length ? { ok: false, problems } : { ok: true, value: { ...v, evidenceUrl: v.evidenceUrl || undefined, cycle: v.cycle || undefined } };
}

/** Best-effort burst limiter (in memory, per server instance). The database-backed provider cap below is the shared one. */
export function createWindowLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string): boolean {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((x) => t - x < windowMs)) hits.delete(k);
      return true;
    },
  };
}

export interface CorrectionStore {
  providerIdBySlug(slug: string): Promise<string | null>;
  /** Corrections for this provider created in the last hour. */
  recentCountForProvider(providerId: string, sinceIso: string): Promise<number>;
  /** claimed values of still-open corrections for the same provider, listing and fact (duplicate check). */
  openClaims(providerId: string, cycleId: string | null, fact: string): Promise<unknown[]>;
  /** Calls public.source_submit_correction. Throws an Error whose message is the database's. */
  submit(args: { providerId: string; cycleId: string | null; fact: string; claimed: string; evidenceUrl: string | null; note: string | null }): Promise<void>;
}

export interface IntakeDeps {
  store: CorrectionStore;
  ipLimiter: { allow(key: string): boolean };
  now?: () => number;
}

export type IntakeResult = { status: 201 | 200 | 202 | 400 | 404 | 422 | 429 | 503; body: Record<string, unknown>; headers?: Record<string, string> };

export async function receiveCorrection(body: unknown, ip: string | null, deps: IntakeDeps): Promise<IntakeResult> {
  const parsed = parseCorrection(body);
  if (!parsed.ok) return { status: 400, body: { ok: false, error: "invalid", problems: parsed.problems } };
  const v = parsed.value;
  // A filled honeypot is answered like a success and stored nowhere.
  if (v.website && v.website.trim()) return { status: 202, body: { ok: true, received: true } };

  if (!deps.ipLimiter.allow(ip ?? "unknown")) return { status: 429, body: { ok: false, error: "rate_limited" }, headers: { "Retry-After": "600" } };

  const now = (deps.now ?? Date.now)();
  try {
    const providerId = await deps.store.providerIdBySlug(v.provider);
    if (!providerId) return { status: 404, body: { ok: false, error: "unknown_provider" } };
    if ((await deps.store.recentCountForProvider(providerId, new Date(now - 3_600_000).toISOString())) >= LIMITS.perProviderPerHour) {
      return { status: 429, body: { ok: false, error: "rate_limited" }, headers: { "Retry-After": "1800" } };
    }
    // Same claim already waiting: a repeat (a double click, a retry) is acknowledged, not stored twice.
    const open = await deps.store.openClaims(providerId, v.cycle ?? null, v.fact);
    if (open.some((c) => c === v.claimed)) return { status: 200, body: { ok: true, received: true, duplicate: true } };
    await deps.store.submit({ providerId, cycleId: v.cycle ?? null, fact: v.fact, claimed: v.claimed, evidenceUrl: v.evidenceUrl ?? null, note: v.note || null });
    return { status: 201, body: { ok: true, received: true } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    // A listing that is not this provider's looks the same as one that does not exist: no way to probe other providers' listings.
    if (/does not belong|Unknown provider|Unknown cycle/i.test(msg) || /foreign key/i.test(msg)) return { status: 422, body: { ok: false, error: "unknown_listing" } };
    console.error("correction intake failed", msg.slice(0, 200));
    return { status: 503, body: { ok: false, error: "unavailable" } };
  }
}
