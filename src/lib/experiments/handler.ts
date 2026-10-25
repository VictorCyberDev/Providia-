/**
 * Operator API for experiments (M28): POST|GET /api/experiments/<verb> with Authorization: Bearer $GROWTH_OPERATOR_TOKEN.
 * Same discipline as the growth API: 404 on a missing/short/wrong token or unknown verb, strict zod bodies (paths and
 * messages only on error, never submitted values), Idempotency-Key required on writes, rate limit counted from the audit
 * table, one audit row per call (a hash of the canonical body, never the body), SQL errors mapped to 4xx.
 */
import { z } from "zod";
import { operatorTokenOk } from "@/lib/growth/auth";
import { sha256Hex, stableStringify } from "@/lib/growth/canonical";
import { call, type ExperimentsRpc } from "./db";
import { DecisionRefusal, defineExperiment, evaluateExperiment, ExperimentRefusal, learnedReadModel, listExperiments, recordExperimentDecision, startExperiment, stopExperiment } from "./service";

export const MAX_BODY_BYTES = 262_144;
export const RATE_LIMIT_PER_MINUTE = 120;

const uuid = z.string().uuid();
const idem = { idempotency_key: z.string().min(8).max(128).optional() };

export interface VerbDef {
  kind: "write" | "read";
  schema: z.ZodType;
  run: (ctx: { rpc: ExperimentsRpc; body: Record<string, unknown>; key: string | null; now: Date }) => Promise<unknown>;
}

export const VERBS: Record<string, VerbDef> = {
  define_experiment: {
    kind: "write",
    schema: z.object({ ...idem, definition: z.record(z.string(), z.unknown()) }).strict(),
    run: ({ rpc, body, key }) => defineExperiment(rpc, body.definition as Record<string, unknown>, key!),
  },
  start_experiment: {
    kind: "write",
    schema: z.object({ ...idem, experiment_id: uuid }).strict(),
    run: ({ rpc, body, key }) => startExperiment(rpc, String(body.experiment_id), key!),
  },
  stop_experiment: {
    kind: "write",
    schema: z.object({ ...idem, experiment_id: uuid, reason: z.string().trim().min(5).max(2000) }).strict(),
    run: ({ rpc, body, key }) => stopExperiment(rpc, String(body.experiment_id), String(body.reason), key!),
  },
  evaluate_experiment: {
    kind: "write",
    schema: z.object({ ...idem, experiment_id: uuid, auto_stop: z.boolean().optional() }).strict(),
    run: async ({ rpc, body, now }) => {
      const out = await evaluateExperiment(rpc, String(body.experiment_id), { now, autoStop: body.auto_stop !== false });
      return { experimentId: out.experimentId, status: out.status, analysisId: out.analysisId, saved: out.saved, stopped: out.stopped, analysis: out.analysis };
    },
  },
  record_decision: {
    kind: "write",
    schema: z
      .object({
        ...idem,
        experiment_id: uuid,
        analysis_id: uuid,
        decision: z.enum(["ship", "stop", "extend", "inconclusive"]),
        override_reason: z.string().trim().max(2000).optional(),
        observation_ids: z.array(uuid).max(50).optional(),
        decided_by: z.string().trim().min(1).max(80).optional(),
      })
      .strict(),
    run: ({ rpc, body, key }) =>
      recordExperimentDecision(
        rpc,
        {
          experimentId: String(body.experiment_id),
          analysisId: String(body.analysis_id),
          decision: body.decision as "ship" | "stop" | "extend" | "inconclusive",
          overrideReason: body.override_reason as string | undefined,
          observationIds: body.observation_ids as string[] | undefined,
          decidedBy: body.decided_by as string | undefined,
        },
        key!,
      ),
  },
  list_experiments: {
    kind: "read",
    schema: z.object({ status: z.enum(["planned", "running", "stopped", "completed"]).optional(), limit: z.number().int().min(1).max(200).optional() }).strict(),
    run: ({ rpc, body }) => listExperiments(rpc, body as { status?: string; limit?: number }),
  },
  get_experiment: {
    kind: "read",
    schema: z.object({ experiment_id: uuid }).strict(),
    run: ({ rpc, body }) => call(rpc, "experiments_api_get", { p: { experiment_id: body.experiment_id } }),
  },
  learned: {
    kind: "read",
    schema: z.object({ area: z.enum(["search", "product", "learning", "conversion", "distribution", "referrals", "partnerships"]).optional() }).strict(),
    run: ({ rpc, body }) => learnedReadModel(rpc, body.area as string | undefined),
  },
};

export interface HandlerDeps {
  rpc: ExperimentsRpc;
  token: string | undefined;
  now?: () => Date;
  rateLimitPerMinute?: number;
}

const headers = { "Cache-Control": "no-store" };
const json = (body: unknown, status: number, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...headers, ...extra } });
const notFound = () => new Response("Not found", { status: 404, headers });

/** experiments:<code> raised by the SQL functions -> HTTP status. */
export function statusFor(code: string): number {
  if (code === "not_found" || code === "analysis_not_found") return 404;
  if (["idempotency_key_reused", "exp_key_taken", "bad_transition", "terminal_status", "decision_already_recorded", "layer_overlap", "definition_changed", "frozen"].includes(code)) return 409;
  if (code.startsWith("missing_") && code !== "missing_learning") return 400;
  if (code === "bad_idempotency_key") return 400;
  return 422;
}

async function audit(rpc: ExperimentsRpc, entry: { verb: string; idem_key: string | null; outcome: string; http_status: number; request_hash: string | null; detail?: Record<string, unknown> }) {
  try {
    await call(rpc, "experiments_api_audit", { p: { ...entry, detail: entry.detail ?? {} } });
    return true;
  } catch (e) {
    console.error("experiments audit failed", e instanceof Error ? e.message : "unknown");
    return false;
  }
}

export async function handleExperimentsRequest(request: Request, verb: string, deps: HandlerDeps): Promise<Response> {
  if (!operatorTokenOk(request.headers.get("authorization"), deps.token)) return notFound();
  const def = Object.prototype.hasOwnProperty.call(VERBS, verb) ? VERBS[verb] : undefined;
  if (!def) return notFound();
  const method = request.method.toUpperCase();
  if (!(method === "POST" || (method === "GET" && def.kind === "read"))) return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: def.kind === "read" ? "GET, POST" : "POST" });
  const rpc = deps.rpc;
  const now = (deps.now ?? (() => new Date()))();

  try {
    const { count } = await call<{ count: number }>(rpc, "experiments_api_rate_count", { p: { window_seconds: 60 } });
    if (Number(count) >= (deps.rateLimitPerMinute ?? RATE_LIMIT_PER_MINUTE)) {
      await audit(rpc, { verb, idem_key: null, outcome: "rate_limited", http_status: 429, request_hash: null });
      return json({ ok: false, error: "rate_limited" }, 429, { "Retry-After": "30" });
    }
  } catch {
    return json({ ok: false, error: "unavailable" }, 503);
  }

  let raw: unknown = {};
  if (method === "POST") {
    const text = await request.text().catch(() => "");
    if (text.length > MAX_BODY_BYTES) {
      await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 413, request_hash: null, detail: { reason: "too_large" } });
      return json({ ok: false, error: "too_large" }, 413);
    }
    if (text.trim()) {
      try {
        raw = JSON.parse(text);
      } catch {
        await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 400, request_hash: null, detail: { reason: "invalid_json" } });
        return json({ ok: false, error: "invalid_json" }, 400);
      }
    }
  } else {
    const q: Record<string, unknown> = {};
    for (const [k, v] of new URL(request.url).searchParams) q[k] = /^\d+$/.test(v) && k === "limit" ? Number(v) : v;
    raw = q;
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return json({ ok: false, error: "invalid_body" }, 400);
  const requestHash = sha256Hex(stableStringify(raw));

  const parsed = def.schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message }));
    await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 400, request_hash: requestHash, detail: { reason: "validation", issues } });
    return json({ ok: false, error: "validation", issues }, 400);
  }
  const body = { ...(parsed.data as Record<string, unknown>) };
  const idemKey = (request.headers.get("idempotency-key") ?? (typeof body.idempotency_key === "string" ? body.idempotency_key : null)) || null;
  delete body.idempotency_key;
  if (def.kind === "write" && (!idemKey || idemKey.length < 8 || idemKey.length > 128)) {
    await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 400, request_hash: requestHash, detail: { reason: "idempotency_key_required" } });
    return json({ ok: false, error: "idempotency_key_required", hint: "send an Idempotency-Key header (8-128 chars)" }, 400);
  }

  try {
    const result = await def.run({ rpc, body, key: idemKey, now });
    const replayed = Boolean(result && typeof result === "object" && (result as { replayed?: boolean }).replayed);
    const audited = await audit(rpc, { verb, idem_key: idemKey, outcome: replayed ? "replayed" : "ok", http_status: 200, request_hash: requestHash });
    return json({ ok: true, verb, result, ...(audited ? {} : { auditWarning: "audit_write_failed" }) }, 200);
  } catch (e) {
    if (e instanceof ExperimentRefusal) {
      const issues = e.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));
      await audit(rpc, { verb, idem_key: idemKey, outcome: "rejected", http_status: 422, request_hash: requestHash, detail: { code: "refused", codes: [...new Set(issues.map((i) => i.code))] } });
      return json({ ok: false, error: "refused", issues }, 422);
    }
    if (e instanceof DecisionRefusal) {
      await audit(rpc, { verb, idem_key: idemKey, outcome: "rejected", http_status: 422, request_hash: requestHash, detail: { code: "decision_refused", codes: e.issues.map((i) => i.code) } });
      return json({ ok: false, error: "decision_refused", issues: e.issues }, 422);
    }
    const message = e instanceof Error ? e.message : "";
    const m = /^experiments:([a-z_]+)(?::([\s\S]*))?$/.exec(message);
    const dbCode = (e as { code?: string })?.code;
    let status = 500;
    let error = "internal_error";
    let codes: string[] | undefined;
    if (m) {
      error = m[1]!;
      status = statusFor(error);
      if (error === "prereg_incomplete" && m[2]) codes = m[2].split(",").filter((c) => /^[a-z_]+$/.test(c));
    } else if (dbCode === "23514" || dbCode === "23503" || dbCode === "23505" || dbCode === "22P02" || dbCode === "22007" || dbCode === "22003") {
      status = 422;
      error = "constraint_violation";
    }
    await audit(rpc, { verb, idem_key: idemKey, outcome: status >= 500 ? "error" : "rejected", http_status: status, request_hash: requestHash, detail: { code: error } });
    if (status >= 500) console.error("experiments verb failed", verb, dbCode ?? (e instanceof Error ? e.name : "unknown"));
    return json({ ok: false, error, ...(codes ? { codes } : {}) }, status);
  }
}
