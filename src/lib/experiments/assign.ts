/**
 * Server-side assignment and exposure (M28).
 *
 * `getAssignment` is what a server component calls. It reads the running-experiment config (cached per instance for a short
 * TTL), derives the subject from the cookie / signed-in user, and runs the pure assignment. It never logs anything:
 * exposure is logged only when the variant is actually rendered, by <ExposureBeacon> (client) calling /api/experiments/exposure,
 * which RECOMPUTES the assignment on the server, so a client can never claim a variant it was not given.
 *
 * Do NOT call getAssignment from a statically cached public page: reading the cookie makes the route dynamic. Use it where a
 * request is already dynamic, or render the default experience and let a client island choose (see docs/EXPERIMENTS.md).
 */
import { assign, type AssignableExperiment, type AssignContext, type Assignment } from "@/domain/experiments/assignment";
import { call, type ExperimentsRpc } from "./db";
import { contextFromHeaders, hashSubject, resolveSubject } from "./subject";

export interface RunningConfig {
  experiments: AssignableExperiment[];
}

interface RawConfig {
  experiments: Array<{
    key: string;
    status: AssignableExperiment["status"];
    salt: string;
    unit: AssignableExperiment["unit"];
    surface: string;
    layer: { key: string; start: number; end: number };
    variants: Array<{ key: string; weight: number; isControl: boolean }>;
    population: AssignableExperiment["population"];
  }>;
}

export const CONFIG_TTL_MS = 60_000;
let cache: { at: number; config: RunningConfig } | null = null;

export function mapConfig(raw: RawConfig): RunningConfig {
  return {
    experiments: (raw.experiments ?? []).map((e) => ({
      key: e.key,
      salt: e.salt,
      status: e.status,
      unit: e.unit,
      layer: { key: e.layer.key, start: e.layer.start, end: e.layer.end },
      variants: e.variants.map((v) => ({ key: v.key, weight: v.weight, isControl: v.isControl })),
      population: e.population ?? {},
    })),
  };
}

/** Load the running config. A DB failure yields NO experiments (everyone sees the default), never an error page. */
export async function loadRunningConfig(rpc: ExperimentsRpc, opts: { now?: number; ttlMs?: number; bypassCache?: boolean } = {}): Promise<RunningConfig> {
  const now = opts.now ?? Date.now();
  const ttl = opts.ttlMs ?? CONFIG_TTL_MS;
  if (!opts.bypassCache && cache && now - cache.at < ttl) return cache.config;
  try {
    const raw = await call<RawConfig>(rpc, "experiments_api_running_config", { p: {} });
    const config = mapConfig(raw);
    cache = { at: now, config };
    return config;
  } catch {
    return { experiments: [] };
  }
}

export const resetConfigCache = () => {
  cache = null;
};

export interface RequestLike {
  headers: { get(name: string): string | null };
}

export interface AssignmentResult extends Assignment {
  experiment: string;
  /** Present only when enrolled: what the exposure endpoint will store (never the raw subject). */
  subjectHash?: string;
}

/** Pure core used by both the render path and the exposure endpoint (so they cannot disagree). */
export function assignFromConfig(config: RunningConfig, experimentKey: string, req: RequestLike, userId: string | null): AssignmentResult {
  const exp = config.experiments.find((e) => e.key === experimentKey);
  if (!exp) return { experiment: experimentKey, enrolled: false, variant: null, reason: "not_running" };
  const subject = resolveSubject(exp.unit, { cookieHeader: req.headers.get("cookie"), userId });
  const ctx: AssignContext = contextFromHeaders(req.headers, userId !== null);
  const a = assign(exp, subject, ctx);
  return { experiment: experimentKey, ...a, ...(a.enrolled && subject ? { subjectHash: hashSubject(exp.salt, subject) } : {}) };
}

/** What a server component calls. `variant === null` means "render the default experience". */
export async function getAssignment(rpc: ExperimentsRpc, experimentKey: string, req: RequestLike, userId: string | null = null): Promise<AssignmentResult> {
  const config = await loadRunningConfig(rpc);
  return assignFromConfig(config, experimentKey, req, userId);
}

/** Exposure: recompute the assignment, then log it idempotently. Returns what happened without ever throwing on bad input. */
export async function logExposure(rpc: ExperimentsRpc, experimentKey: string, req: RequestLike, userId: string | null): Promise<{ logged: boolean; reason: string }> {
  const config = await loadRunningConfig(rpc);
  const a = assignFromConfig(config, experimentKey, req, userId);
  if (!a.enrolled || !a.variant || !a.subjectHash) return { logged: false, reason: a.reason };
  const r = await call<{ logged: boolean; reason: string }>(rpc, "experiments_api_log_exposure", { p: { exp_key: experimentKey, subject_hash: a.subjectHash, variant: a.variant } });
  return { logged: Boolean(r.logged), reason: r.reason };
}

/** A metric event for the current subject. Stored only if the subject was exposed and the metric is declared by the experiment. */
export async function logMetric(rpc: ExperimentsRpc, experimentKey: string, metric: string, req: RequestLike, userId: string | null): Promise<{ recorded: boolean; reason: string }> {
  const config = await loadRunningConfig(rpc);
  const a = assignFromConfig(config, experimentKey, req, userId);
  if (!a.enrolled || !a.subjectHash) return { recorded: false, reason: a.reason };
  const r = await call<{ recorded: boolean; reason: string }>(rpc, "experiments_api_record_metric", { p: { exp_key: experimentKey, subject_hash: a.subjectHash, metric } });
  return { recorded: Boolean(r.recorded), reason: r.reason };
}

/**
 * A metric event for a KNOWN signed-in user from server code that has no browser request (an email unsubscribe, a report
 * handled in a job). Only `unit: "user"` experiments can be attributed this way. Stored only if that user was exposed and the
 * metric is declared by the experiment; no assignment is computed and nothing is invented for users who were never exposed.
 */
export async function logMetricForUser(rpc: ExperimentsRpc, experimentKey: string, metric: string, userId: string): Promise<{ recorded: boolean; reason: string }> {
  const config = await loadRunningConfig(rpc);
  const exp = config.experiments.find((e) => e.key === experimentKey);
  if (!exp || exp.unit !== "user") return { recorded: false, reason: exp ? "not_user_unit" : "not_running" };
  const subject = resolveSubject("user", { userId });
  if (!subject) return { recorded: false, reason: "no_subject" };
  const r = await call<{ recorded: boolean; reason: string }>(rpc, "experiments_api_record_metric", { p: { exp_key: experimentKey, subject_hash: hashSubject(exp.salt, subject), metric } });
  return { recorded: Boolean(r.recorded), reason: r.reason };
}
